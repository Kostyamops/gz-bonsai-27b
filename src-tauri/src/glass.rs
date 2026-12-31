#[cfg(target_os = "macos")]
extern "C" {
    fn bonsai_glass(web: *mut std::ffi::c_void, frames: *const f64);
    fn bonsai_has_glass() -> bool;
}

#[tauri::command]
pub fn sync_glass(
    window: tauri::WebviewWindow,
    frames: Option<[[f64; 4]; 4]>,
) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        if !unsafe { bonsai_has_glass() } {
            return Ok(false);
        }
        if frames.iter().flatten().any(|[x, y, w, h]| {
            ![x, y, w, h].iter().all(|n| n.is_finite())
                || !(0.0..=64.0).contains(w)
                || !(0.0..=64.0).contains(h)
        }) {
            return Err("Invalid glass bounds".into());
        }
        window
            .with_webview(move |web| {
                // The borrowed WKWebView and the frame array are valid for this main-thread call.
                unsafe {
                    bonsai_glass(
                        web.inner(),
                        frames
                            .as_ref()
                            .map_or(std::ptr::null(), |f| f.as_ptr().cast()),
                    )
                }
            })
            .map_err(|e| e.to_string())?;
        Ok(true)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, frames);
        Ok(false)
    }
}
