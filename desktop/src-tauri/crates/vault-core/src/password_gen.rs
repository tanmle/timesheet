use rand::RngCore;
use zeroize::Zeroize;

const UPPER: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER: &[u8] = b"abcdefghijkmnopqrstuvwxyz";
const DIGITS: &[u8] = b"23456789";
const SYMBOLS: &[u8] = b"!@#$%^&*-_=+";
const ALL: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+";

pub fn generate_strong_password(length: usize) -> String {
    let len = length.max(4);
    let mut bytes = vec![0u8; len];
    rand::thread_rng().fill_bytes(&mut bytes);

    let mut chars = Vec::with_capacity(len);
    chars.push(UPPER[(bytes[0] as usize) % UPPER.len()]);
    chars.push(LOWER[(bytes[1] as usize) % LOWER.len()]);
    chars.push(DIGITS[(bytes[2] as usize) % DIGITS.len()]);
    chars.push(SYMBOLS[(bytes[3] as usize) % SYMBOLS.len()]);

    for &b in bytes.iter().skip(4) {
        chars.push(ALL[(b as usize) % ALL.len()]);
    }

    for i in (1..chars.len()).rev() {
        let j = (bytes[i] as usize) % (i + 1);
        chars.swap(i, j);
    }

    bytes.zeroize();
    let out = String::from_utf8(chars.clone()).unwrap_or_default();
    chars.zeroize();
    out
}
