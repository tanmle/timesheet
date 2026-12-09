use win_integration::dpapi::{dpapi_protect, dpapi_unprotect};

#[test]
fn dpapi_roundtrip() {
    let secret = b"myday-vault-dpapi-test-payload-2026";
    let protected = dpapi_protect(secret).expect("dpapi_protect should succeed");
    assert_ne!(protected.as_slice(), secret);
    let unprotected = dpapi_unprotect(&protected).expect("dpapi_unprotect should succeed");
    assert_eq!(unprotected.as_slice(), secret);
}
