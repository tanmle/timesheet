use crate::{Result, WinError};

#[cfg(windows)]
pub fn clipboard_set_sensitive(text: &str) -> Result<()> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HANDLE, HGLOBAL};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    const CF_UNICODETEXT_U32: u32 = 13;

    unsafe fn alloc_bytes(bytes: &[u8]) -> Result<HGLOBAL> {
        let h = GlobalAlloc(GMEM_MOVEABLE, bytes.len())
            .map_err(|e| WinError::Clipboard(e.to_string()))?;
        let ptr = GlobalLock(h);
        if ptr.is_null() {
            return Err(WinError::Clipboard("GlobalLock failed".into()));
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr as *mut u8, bytes.len());
        let _ = GlobalUnlock(h);
        Ok(h)
    }

    unsafe fn register_format(name: &str) -> u32 {
        let wide: Vec<u16> = OsStr::new(name).encode_wide().chain(Some(0)).collect();
        RegisterClipboardFormatW(PCWSTR(wide.as_ptr()))
    }

    unsafe {
        OpenClipboard(None).map_err(|e| WinError::Clipboard(e.to_string()))?;
        let res = (|| -> Result<()> {
            EmptyClipboard().map_err(|e| WinError::Clipboard(e.to_string()))?;

            let wide: Vec<u16> = OsStr::new(text).encode_wide().chain(Some(0)).collect();
            let byte_slice =
                std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            let h_text = alloc_bytes(byte_slice)?;
            SetClipboardData(CF_UNICODETEXT_U32, HANDLE(h_text.0))
                .map_err(|e| WinError::Clipboard(e.to_string()))?;

            // Exclude from Windows Clipboard History (Win+V), Cloud Sync, and Monitor Processing
            let dword_zero: [u8; 4] = 0u32.to_le_bytes();
            let dword_one: [u8; 4] = 1u32.to_le_bytes();

            let fmt_exclude = register_format("ExcludeClipboardContentFromMonitorProcessing");
            if fmt_exclude != 0 {
                if let Ok(h) = alloc_bytes(&dword_one) {
                    let _ = SetClipboardData(fmt_exclude, HANDLE(h.0));
                }
            }
            let fmt_history = register_format("CanIncludeInClipboardHistory");
            if fmt_history != 0 {
                if let Ok(h) = alloc_bytes(&dword_zero) {
                    let _ = SetClipboardData(fmt_history, HANDLE(h.0));
                }
            }
            let fmt_cloud = register_format("CanUploadToCloudClipboard");
            if fmt_cloud != 0 {
                if let Ok(h) = alloc_bytes(&dword_zero) {
                    let _ = SetClipboardData(fmt_cloud, HANDLE(h.0));
                }
            }
            Ok(())
        })();
        let _ = CloseClipboard();
        res
    }
}

#[cfg(not(windows))]
pub fn clipboard_set_sensitive(text: &str) -> Result<()> {
    let mut cb = arboard::Clipboard::new().map_err(|e| WinError::Clipboard(e.to_string()))?;
    cb.set_text(text.to_string())
        .map_err(|e| WinError::Clipboard(e.to_string()))
}

pub fn clipboard_get_text() -> Result<String> {
    let mut cb = arboard::Clipboard::new().map_err(|e| WinError::Clipboard(e.to_string()))?;
    cb.get_text().map_err(|e| WinError::Clipboard(e.to_string()))
}

pub fn clipboard_clear_if_unchanged(expected: &str) {
    if let Ok(current) = clipboard_get_text() {
        if current == expected {
            if let Ok(mut cb) = arboard::Clipboard::new() {
                let _ = cb.clear();
            }
        }
    }
}

pub fn clipboard_get_image_rgba() -> Result<(usize, usize, Vec<u8>)> {
    let mut cb = arboard::Clipboard::new().map_err(|e| WinError::Clipboard(e.to_string()))?;
    let img = cb
        .get_image()
        .map_err(|e| WinError::Clipboard(e.to_string()))?;
    Ok((img.width, img.height, img.bytes.into_owned()))
}

#[cfg(windows)]
pub fn clipboard_get_file_paths() -> Result<Vec<String>> {
    use windows::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, IsClipboardFormatAvailable, OpenClipboard,
    };
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    const CF_HDROP_U32: u32 = 15;

    unsafe {
        if IsClipboardFormatAvailable(CF_HDROP_U32).is_err() {
            return Ok(Vec::new());
        }
        OpenClipboard(None).map_err(|e| WinError::Clipboard(e.to_string()))?;
        let res = (|| -> Result<Vec<String>> {
            let handle =
                GetClipboardData(CF_HDROP_U32).map_err(|e| WinError::Clipboard(e.to_string()))?;
            let hdrop = HDROP(handle.0);
            let count = DragQueryFileW(hdrop, u32::MAX, None);
            let mut paths = Vec::with_capacity(count as usize);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None);
                if len == 0 {
                    continue;
                }
                let mut buf = vec![0u16; (len + 1) as usize];
                let copied = DragQueryFileW(hdrop, i, Some(&mut buf));
                if copied > 0 {
                    paths.push(String::from_utf16_lossy(&buf[..copied as usize]));
                }
            }
            Ok(paths)
        })();
        let _ = CloseClipboard();
        res
    }
}

#[cfg(not(windows))]
pub fn clipboard_get_file_paths() -> Result<Vec<String>> {
    Ok(Vec::new())
}
