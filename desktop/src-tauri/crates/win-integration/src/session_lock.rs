#[cfg(windows)]
pub fn on_session_lock<F>(callback: F)
where
    F: Fn() + Send + Sync + 'static,
{
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::sync::OnceLock;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::RemoteDesktop::{
        WTSRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, RegisterClassW,
        TranslateMessage, HWND_MESSAGE, MSG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_POWERBROADCAST,
        WM_WTSSESSION_CHANGE, WNDCLASSW,
    };

    const WTS_SESSION_LOCK_U32: usize = 0x7;
    const PBT_APMSUSPEND_U32: usize = 0x4;

    static CALLBACK: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();
    let _ = CALLBACK.set(Box::new(callback));

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_WTSSESSION_CHANGE if wparam.0 == WTS_SESSION_LOCK_U32 => {
                if let Some(cb) = CALLBACK.get() {
                    cb();
                }
            }
            WM_POWERBROADCAST if wparam.0 == PBT_APMSUSPEND_U32 => {
                if let Some(cb) = CALLBACK.get() {
                    cb();
                }
            }
            _ => {}
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    std::thread::spawn(|| unsafe {
        let class_name: Vec<u16> = OsStr::new("MyDayVaultSessionWatcher")
            .encode_wide()
            .chain(Some(0))
            .collect();
        let hinstance = GetModuleHandleW(None).unwrap_or_default();
        let wc = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance.into(),
            lpszClassName: PCWSTR(class_name.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&wc);

        if let Ok(hwnd) = CreateWindowExW(
            WINDOW_EX_STYLE::default(),
            PCWSTR(class_name.as_ptr()),
            PCWSTR(class_name.as_ptr()),
            WINDOW_STYLE::default(),
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            None,
            hinstance,
            None,
        ) {
            let _ = WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    });
}

#[cfg(not(windows))]
pub fn on_session_lock<F>(_callback: F)
where
    F: Fn() + Send + Sync + 'static,
{
}
