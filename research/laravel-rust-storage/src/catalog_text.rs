use super::*;
pub(crate) fn text(value:&str,required:bool)->laravel::Result<String>{
    let s:String=value.trim_matches(js_space).chars().map(|c| match c {
        '\u{06f0}'..='\u{06f9}' => char::from(b'0'+(c as u32-0x06f0) as u8),
        '\u{0660}'..='\u{0669}' => char::from(b'0'+(c as u32-0x0660) as u8),
        _=>c
    }).collect();
    laravel::abort_unless((!required||!s.is_empty()) && s.encode_utf16().count()<=250 && !s.chars().any(|c|c<='\u{001f}'),422)?;
    Ok(s)
}
