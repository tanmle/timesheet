use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::{connect_async, tungstenite::Message};

#[derive(Debug, Clone)]
pub enum RealtimeEvent {
    VaultChanged,
    KeyVersionChanged(i32),
    Connected,
    Disconnected,
}

pub fn spawn_realtime_listener(
    base_url: String,
    anon_key: String,
    user_id: String,
    mut token_rx: watch::Receiver<String>,
    event_tx: mpsc::Sender<RealtimeEvent>,
    mut stop_rx: watch::Receiver<bool>,
) {
    tokio::spawn(async move {
        let mut backoff_secs = 1u64;
        loop {
            if *stop_rx.borrow() {
                break;
            }
            let ws_base = if base_url.starts_with("https://") {
                base_url.replacen("https://", "wss://", 1)
            } else if base_url.starts_with("http://") {
                base_url.replacen("http://", "ws://", 1)
            } else {
                format!("wss://{base_url}")
            };
            let ws_url = format!("{ws_base}/realtime/v1/websocket?apikey={anon_key}&vsn=1.0.0");

            match connect_async(&ws_url).await {
                Ok((ws_stream, _)) => {
                    backoff_secs = 1;
                    let (mut write, mut read) = ws_stream.split();
                    let topic = format!("realtime:vault-{user_id}");
                    let jwt = token_rx.borrow().clone();

                    let join_msg = json!({
                        "topic": topic,
                        "event": "phx_join",
                        "payload": {
                            "config": {
                                "postgres_changes": [
                                    { "event": "*", "schema": "public", "table": "totp_vault_meta", "filter": format!("user_id=eq.{user_id}") },
                                    { "event": "*", "schema": "public", "table": "totp_entries", "filter": format!("user_id=eq.{user_id}") },
                                    { "event": "*", "schema": "public", "table": "totp_projects", "filter": format!("user_id=eq.{user_id}") },
                                    { "event": "*", "schema": "public", "table": "credential_entries", "filter": format!("user_id=eq.{user_id}") },
                                    { "event": "*", "schema": "public", "table": "vault_shares", "filter": format!("recipient_id=eq.{user_id}") },
                                    { "event": "*", "schema": "public", "table": "vault_shares", "filter": format!("owner_id=eq.{user_id}") },
                                    { "event": "*", "schema": "public", "table": "vault_audit", "filter": format!("owner_id=eq.{user_id}") }
                                ]
                            },
                            "access_token": jwt
                        },
                        "ref": "1"
                    });

                    if write.send(Message::Text(join_msg.to_string().into())).await.is_err() {
                        let _ = event_tx.send(RealtimeEvent::Disconnected).await;
                        continue;
                    }

                    let _ = event_tx.send(RealtimeEvent::Connected).await;
                    let mut heartbeat = tokio::time::interval(std::time::Duration::from_secs(25));
                    let mut ref_counter = 2u64;

                    loop {
                        tokio::select! {
                            _ = stop_rx.changed() => {
                                if *stop_rx.borrow() {
                                    return;
                                }
                            }
                            _ = heartbeat.tick() => {
                                ref_counter += 1;
                                let hb = json!({
                                    "topic": "phoenix",
                                    "event": "heartbeat",
                                    "payload": {},
                                    "ref": ref_counter.to_string()
                                });
                                if write.send(Message::Text(hb.to_string().into())).await.is_err() {
                                    break;
                                }
                            }
                            res = token_rx.changed() => {
                                if res.is_ok() {
                                    let new_jwt = token_rx.borrow().clone();
                                    ref_counter += 1;
                                    let msg = json!({
                                        "topic": topic,
                                        "event": "access_token",
                                        "payload": { "access_token": new_jwt },
                                        "ref": ref_counter.to_string()
                                    });
                                    let _ = write.send(Message::Text(msg.to_string().into())).await;
                                }
                            }
                            frame = read.next() => {
                                match frame {
                                    Some(Ok(Message::Text(txt))) => {
                                        if let Ok(val) = serde_json::from_str::<Value>(&txt) {
                                            if val.get("event").and_then(|e| e.as_str()) == Some("postgres_changes") {
                                                let data = &val["payload"]["data"];
                                                let table = data.get("table").and_then(|t| t.as_str()).unwrap_or("");
                                                let ev_type = data.get("type").and_then(|t| t.as_str()).unwrap_or("");
                                                if table == "totp_vault_meta" && ev_type == "UPDATE" {
                                                    if let Some(kv) = data["record"].get("key_version").and_then(|v| v.as_i64()) {
                                                        let _ = event_tx.send(RealtimeEvent::KeyVersionChanged(kv as i32)).await;
                                                        continue;
                                                    }
                                                }
                                                let _ = event_tx.send(RealtimeEvent::VaultChanged).await;
                                            }
                                        }
                                    }
                                    Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                                    _ => {}
                                }
                            }
                        }
                    }
                    let _ = event_tx.send(RealtimeEvent::Disconnected).await;
                }
                Err(_) => {
                    let _ = event_tx.send(RealtimeEvent::Disconnected).await;
                }
            }

            tokio::select! {
                _ = tokio::time::sleep(std::time::Duration::from_secs(backoff_secs)) => {}
                _ = stop_rx.changed() => {
                    if *stop_rx.borrow() {
                        break;
                    }
                }
            }
            backoff_secs = (backoff_secs * 2).min(30);
        }
    });
}
