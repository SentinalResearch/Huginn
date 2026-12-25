//! `message_framing`: cuts a stream of bytes into JSON messages, the way both the Language Server
//! Protocol (basedpyright) and the Debug Adapter Protocol (debugpy) send them.
//!
//! They talk JSON over a pipe or a connection. Each message is a small
//! header block, a blank line, then exactly that many bytes of JSON:
//!
//! ```text
//! Content-Length: 52\r\n
//! \r\n
//! {"jsonrpc":"2.0","method":"initialized","params":{}}
//! ```
//!
//! This file only cuts the byte stream into messages and wraps messages for sending; it never
//! looks inside the JSON (the UI does that). Pure apart from the reader it is given, so the
//! tests feed it bytes directly. Used by language_server.rs and debugger.rs.

use std::io::BufRead;

/// The one header every message must carry: how many bytes of JSON follow.
const LENGTH_HEADER: &str = "content-length:";

/// The biggest message accepted (64 MB). A real one is far smaller; a broken header claiming
/// more would otherwise make us try to allocate it.
const MAX_MESSAGE_BYTES: usize = 64 * 1024 * 1024;

/// Wraps one JSON message in its header, ready to send.
pub fn frame(json: &str) -> Vec<u8> {
    let mut bytes = format!("Content-Length: {}\r\n\r\n", json.len()).into_bytes();
    bytes.extend_from_slice(json.as_bytes());
    bytes
}

/// Reads the next whole message from `reader` and returns its JSON text.
///
/// Returns `Ok(None)` when the stream ends cleanly (the other side ended). Other header lines
/// (`Content-Type`) are skipped, as the protocol allows.
/// Errors: a header without a length, a length over `MAX_MESSAGE_BYTES`, a stream that ends in
/// the middle of a message, or JSON that is not UTF-8.
pub fn read_message(reader: &mut impl BufRead) -> std::io::Result<Option<String>> {
    let Some(length) = read_headers(reader)? else { return Ok(None) };
    let mut body = vec![0; length];
    reader.read_exact(&mut body)?;
    String::from_utf8(body).map(Some).map_err(|e| invalid(format!("message is not UTF-8: {e}")))
}

/// Reads header lines up to the blank line and returns the Content-Length, or `None` at a clean end of stream.
fn read_headers(reader: &mut impl BufRead) -> std::io::Result<Option<usize>> {
    let mut length = None;
    let mut line = String::new();
    loop {
        line.clear();
        if reader.read_line(&mut line)? == 0 {
            // End of stream: clean only if no header of a new message had started.
            return if length.is_none() { Ok(None) } else { Err(invalid("stream ended inside a header".into())) };
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            // Stray blank lines between messages are skipped; the blank line after headers ends them.
            match length {
                Some(_) => break,
                None => continue,
            }
        }
        if trimmed.to_ascii_lowercase().starts_with(LENGTH_HEADER) {
            let value = trimmed[LENGTH_HEADER.len()..].trim();
            let parsed: usize = value.parse().map_err(|_| invalid(format!("bad Content-Length: {value}")))?;
            if parsed > MAX_MESSAGE_BYTES {
                return Err(invalid(format!("message too large: {parsed} bytes")));
            }
            length = Some(parsed);
        }
    }
    Ok(length)
}

/// An "invalid data" error with a readable reason.
fn invalid(reason: String) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::InvalidData, reason)
}

// Tests double as examples of the wire format.
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn a_framed_message_reads_back() {
        let json = r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#;
        let mut reader = Cursor::new(frame(json));
        assert_eq!(read_message(&mut reader).unwrap().as_deref(), Some(json));
        assert_eq!(read_message(&mut reader).unwrap(), None);
    }

    #[test]
    fn two_messages_in_one_read_come_out_one_by_one() {
        let mut bytes = frame(r#"{"id":1}"#);
        bytes.extend(frame(r#"{"id":2}"#));
        let mut reader = Cursor::new(bytes);
        assert_eq!(read_message(&mut reader).unwrap().as_deref(), Some(r#"{"id":1}"#));
        assert_eq!(read_message(&mut reader).unwrap().as_deref(), Some(r#"{"id":2}"#));
    }

    #[test]
    fn other_headers_are_skipped_and_lengths_count_bytes() {
        // "é" is two bytes in UTF-8: the length counts bytes, not characters.
        let text = "Content-Type: application/vscode-jsonrpc; charset=utf-8\r\ncontent-length: 4\r\n\r\n\"é\"";
        assert_eq!(read_message(&mut Cursor::new(text.as_bytes())).unwrap().as_deref(), Some("\"é\""));
    }

    #[test]
    fn a_cut_message_is_an_error() {
        let mut reader = Cursor::new(b"Content-Length: 10\r\n\r\n{\"id\"".to_vec());
        assert!(read_message(&mut reader).is_err());
        assert!(read_message(&mut Cursor::new(b"Content-Length: x\r\n\r\n".to_vec())).is_err());
    }
}
