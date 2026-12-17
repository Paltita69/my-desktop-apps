//! Audio helpers of the trim editor: cutting an MP3 without re-encoding, encoding FLAC, and copying the tags (artist, album, cover...)
//! from the original song to the trimmed one. Nothing here depends on Tauri.

use lofty::config::WriteOptions;
use lofty::file::{FileType, TaggedFileExt};
use lofty::prelude::*;
use lofty::probe::Probe;
use lofty::tag::{Tag, TagType};
use std::path::Path;

struct Frame {
    start: usize,
    len: usize,
    secs: f64,
}

fn syncsafe(b: &[u8]) -> usize {
    ((b[0] as usize & 0x7f) << 21) | ((b[1] as usize & 0x7f) << 14) | ((b[2] as usize & 0x7f) << 7) | (b[3] as usize & 0x7f)
}

/// The MPEG audio layer III frames of an MP3 file (the ID3v2 tag at the start and a Xing/Info header frame are skipped)
fn mp3_frames(data: &[u8]) -> Vec<Frame> {
    const BR1: [u32; 15] = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    const BR2: [u32; 15] = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    let mut pos = 0;
    if data.len() > 10 && &data[0..3] == b"ID3" {
        let footer = data[5] & 0x10 != 0;
        pos = 10 + syncsafe(&data[6..10]) + if footer { 10 } else { 0 };
    }
    let mut frames = Vec::new();
    while pos + 4 <= data.len() {
        let h = &data[pos..pos + 4];
        if h[0] != 0xFF || (h[1] & 0xE0) != 0xE0 {
            pos += 1;
            continue;
        }
        let ver = (h[1] >> 3) & 3; // 0: MPEG 2.5, 1: reserved, 2: MPEG 2, 3: MPEG 1
        let layer = (h[1] >> 1) & 3; // 1: layer III
        let br_i = (h[2] >> 4) as usize;
        let sr_i = ((h[2] >> 2) & 3) as usize;
        let pad = ((h[2] >> 1) & 1) as usize;
        if ver == 1 || layer != 1 || br_i == 0 || br_i == 15 || sr_i == 3 {
            pos += 1;
            continue;
        }
        let v1 = ver == 3;
        let br = if v1 { BR1[br_i] } else { BR2[br_i] } * 1000;
        let sr = match ver {
            3 => [44100u32, 48000, 32000][sr_i],
            2 => [22050u32, 24000, 16000][sr_i],
            _ => [11025u32, 12000, 8000][sr_i],
        };
        let len = (if v1 { 144 * br / sr } else { 72 * br / sr }) as usize + pad;
        if len < 4 || pos + len > data.len() {
            break; // a partial frame at the very end
        }
        let samples = if v1 { 1152.0 } else { 576.0 };
        frames.push(Frame { start: pos, len, secs: samples / sr as f64 });
        pos += len;
    }
    // the first frame can be a "Xing" / "Info" header that only describes the file, not sound
    if let Some(f) = frames.first() {
        let end = (f.start + 4 + 44).min(data.len());
        if data[f.start + 4..end].windows(4).any(|w| w == b"Xing" || w == b"Info") {
            frames.remove(0);
        }
    }
    frames
}

/// The audio of the MP3 `data` restricted to the `keep` ranges (seconds), cut at frame boundaries (about 26 ms) without re-encoding,
/// so there is no loss of quality. The result has no tags: they are copied afterwards.
pub fn cut_mp3(data: &[u8], keep: &[(f64, f64)]) -> Result<Vec<u8>, String> {
    let frames = mp3_frames(data);
    if frames.is_empty() {
        return Err("no MP3 audio found".to_string());
    }
    let mut out = Vec::new();
    for &(a, b) in keep {
        let mut t = 0.0;
        for f in &frames {
            let mid = t + f.secs / 2.0;
            if mid >= a && mid < b {
                out.extend_from_slice(&data[f.start..f.start + f.len]);
            }
            t += f.secs;
        }
    }
    if out.is_empty() {
        return Err("nothing selected".to_string());
    }
    Ok(out)
}

/// 16-bit interleaved PCM -> a FLAC file (lossless)
pub fn encode_flac(pcm: &[i16], channels: usize, rate: usize) -> Result<Vec<u8>, String> {
    use flacenc::component::BitRepr;
    use flacenc::error::Verify;
    // a block size that divides the song exactly (the encoder pads the last block with silence); 4096 when there is none
    let per_channel = pcm.len() / channels.max(1);
    let block = (1024..=4096usize).rev().find(|b| per_channel % b == 0).unwrap_or(4096);
    let mut cfg = flacenc::config::Encoder::default();
    cfg.block_size = block;
    let config = cfg.into_verified().map_err(|e| format!("{e:?}"))?;
    let samples: Vec<i32> = pcm.iter().map(|&s| s as i32).collect();
    let source = flacenc::source::MemSource::from_samples(&samples, channels, 16, rate);
    let stream = flacenc::encode_with_fixed_block_size(&config, source, config.block_size).map_err(|e| format!("{e:?}"))?;
    let mut sink = flacenc::bitsink::ByteSink::new();
    stream.write(&mut sink).map_err(|e| format!("{e:?}"))?;
    let mut bytes = sink.as_slice().to_vec();
    // The encoder marks STREAMINFO as the last metadata block, which makes the tags added afterwards invisible to players.
    // An empty PADDING block takes over that "last" flag, and the tags can then be added after STREAMINFO.
    if bytes.len() > 42 && &bytes[0..4] == b"fLaC" && bytes[4] & 0x80 != 0 {
        bytes[4] &= 0x7f;
        bytes.splice(42..42, [0x81u8, 0, 0, 0]);
    }
    Ok(bytes)
}

/// Copies the tags (title, artist, album, year, track... and the cover pictures) of `from` onto the file `to`
pub fn copy_tags(from: &Path, to: &Path) -> Result<(), String> {
    let src = Probe::open(from).map_err(|e| e.to_string())?.read().map_err(|e| e.to_string())?;
    let Some(stag) = src.primary_tag().or_else(|| src.first_tag()) else {
        return Ok(());
    };
    let mut dst = Probe::open(to).map_err(|e| e.to_string())?.read().map_err(|e| e.to_string())?;
    // WAV keeps rich tags (with a cover) as an ID3v2 chunk; every other format uses its own native tag type
    let tag_type = if dst.file_type() == FileType::Wav { TagType::Id3v2 } else { dst.primary_tag_type() };
    let mut tag = Tag::new(tag_type);
    for item in stag.items() {
        tag.insert(item.clone());
    }
    for pic in stag.pictures() {
        tag.push_picture(pic.clone());
    }
    dst.insert_tag(tag);
    dst.save_to_path(to, WriteOptions::default()).map_err(|e| e.to_string())
}
