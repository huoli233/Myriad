//! 聚合站 hub 后端层（魔改新增）：Komari 监控聚合、字幕时间轴、配置状态。
//!
//! 接口（均为访客可读，与已有网易云代理同级）：
//! - `GET /api/hub/status` — 配置状态（只报布尔，不回显任何密钥）与接口清单
//! - `GET /api/hub/komari/status` — Komari 节点状态统一 JSON（CPU/内存/磁盘/流量 + 三网延迟丢包）
//! - `GET /api/hub/subtitle/lyrics/{id}` — 网易云歌词解析为逐行字幕时间轴
//! - `GET /api/hub/subtitle/character` — 角色台词字幕（mood 供 Bug 彩蛋切图）
//!
//! 网易云歌单/歌曲/播放链复用已有代理：`/api/proxy/music/netease/{playlist,lyrics,song,play-url,audio}/{id}`。
//!
//! 环境变量：`KOMARI_BASE_URL`、`KOMARI_API_TOKEN`（可选，只出站）、
//! `KOMARI_NODE_UUID`（可选）、`NETEASE_COOKIE`/`MUSIC_U`（可选，私人歌单/VIP）、
//! `HUB_CHARACTER_LINES_JSON`（可选，角色台词数组）。
//! 未配置 Komari 时明确返回 `not_configured`，不用假数据冒充真实监控。
//!
//! 本模块由 gpt-6.3-astra（用户中转站）生成初稿，Muse 审查整合。

use axum::{
    Json,
    extract::Path,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::{Value, json};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

static CACHE: OnceLock<Mutex<Option<(Instant, Value)>>> = OnceLock::new();

const CACHE_TTL: Duration = Duration::from_secs(15);
const KOMARI_TIMEOUT: Duration = Duration::from_secs(3);

fn env_nonempty(key: &str) -> Option<String> {
    std::env::var(key)
        .ok()
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty())
}

pub async fn hub_status() -> Response {
    Json(json!({
        "configured": {
            "komari": env_nonempty("KOMARI_BASE_URL").is_some(),
            "netease_cookie": env_nonempty("NETEASE_COOKIE").is_some()
                || env_nonempty("MUSIC_U").is_some()
        },
        "endpoints": {
            "komari": "/api/hub/komari/status",
            "subtitle_lyrics": "/api/hub/subtitle/lyrics/{id}",
            "subtitle_character": "/api/hub/subtitle/character",
            "netease_playlist": "/api/proxy/music/netease/playlist/{id}",
            "netease_lyrics": "/api/proxy/music/netease/lyrics/{id}",
            "netease_song": "/api/proxy/music/netease/song/{id}",
            "netease_play_url": "/api/proxy/music/netease/play-url/{id}"
        },
        "server_time": chrono::Utc::now().to_rfc3339()
    }))
    .into_response()
}

// 支持普通字段及 cpu.usage 等嵌套字段。
fn get_field<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    key.split('.').try_fold(value, |v, part| v.get(part))
}

fn get_str<'a>(value: &'a Value, keys: &[&str]) -> Option<&'a str> {
    keys.iter().find_map(|key| {
        get_field(value, key)?
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
    })
}

fn get_f64(value: &Value, keys: &[&str]) -> Option<f64> {
    keys.iter().find_map(|key| {
        let v = get_field(value, key)?;
        v.as_f64()
            .or_else(|| v.as_str()?.trim().parse::<f64>().ok())
            .filter(|n| n.is_finite())
    })
}

fn get_u64(value: &Value, keys: &[&str]) -> Option<u64> {
    keys.iter().find_map(|key| {
        let v = get_field(value, key)?;

        // 优先按整数解析，避免大整数经过浮点转换丢失精度。
        if let Some(n) = v.as_u64() {
            return Some(n);
        }

        if let Some(s) = v.as_str() {
            if let Ok(n) = s.trim().parse::<u64>() {
                return Some(n);
            }
        }

        let n = v
            .as_f64()
            .or_else(|| v.as_str()?.trim().parse::<f64>().ok())?;

        (n.is_finite() && n >= 0.0 && n < 18446744073709551616.0)
            .then(|| n as u64)
    })
}

fn get_id(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| {
        let v = get_field(value, key)?;
        match v {
            Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_owned()),
            Value::Number(n) => Some(n.to_string()),
            _ => None,
        }
    })
}

fn get_online(node: &Value) -> Option<bool> {
    if let Some(v) = node.get("online") {
        if let Some(b) = v.as_bool() {
            return Some(b);
        }

        if let Some(n) = v.as_u64() {
            match n {
                0 => return Some(false),
                1 => return Some(true),
                _ => {}
            }
        }

        if let Some(s) = v.as_str() {
            match s.trim().to_ascii_lowercase().as_str() {
                "true" | "1" | "online" => return Some(true),
                "false" | "0" | "offline" => return Some(false),
                _ => {}
            }
        }
    }

    match get_str(node, &["status"])?.to_ascii_lowercase().as_str() {
        "online" | "up" | "running" => Some(true),
        "offline" | "down" | "stopped" => Some(false),
        _ => None,
    }
}

fn usage_percent(used: Option<u64>, total: Option<u64>) -> Option<f64> {
    let (used, total) = (used?, total?);
    (total > 0).then(|| used as f64 / total as f64 * 100.0)
}

// 兼容顶层数组、data 数组和以 UUID 为键的 data 对象。
fn extract_items(value: &Value) -> Option<Vec<(Option<&str>, &Value)>> {
    let data = if value.is_array() {
        value
    } else {
        value.get("data")?
    };

    match data {
        Value::Array(items) => Some(
            items
                .iter()
                .filter(|v| v.is_object())
                .map(|v| (None, v))
                .collect(),
        ),
        Value::Object(items) => Some(
            items
                .iter()
                .filter(|(_, v)| v.is_object())
                .map(|(key, v)| (Some(key.as_str()), v))
                .collect(),
        ),
        _ => None,
    }
}

// 纯函数：通过任务名称识别三网运营商。
fn carrier_of(name: &str) -> Option<(&'static str, &'static str)> {
    let name = name.trim().to_ascii_lowercase();

    if name.contains("电信") || name.contains("telecom") {
        return Some(("telecom", "电信"));
    }
    if name.contains("联通") || name.contains("unicom") {
        return Some(("unicom", "联通"));
    }
    if name.contains("移动") || name.contains("mobile") {
        return Some(("mobile", "移动"));
    }

    // 缩写按独立词元匹配，避免 ICMP / Connect 之类误判。
    let tokens: Vec<&str> = name
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|t| !t.is_empty())
        .collect();
    if tokens.contains(&"ct") {
        Some(("telecom", "电信"))
    } else if tokens.contains(&"cu") {
        Some(("unicom", "联通"))
    } else if tokens.contains(&"cm") {
        Some(("mobile", "移动"))
    } else {
        None
    }
}

#[derive(Serialize)]
struct Carrier {
    id: &'static str,
    name: &'static str,
    latency_ms: Option<f64>,
    loss_percent: Option<f64>,
}

fn build_carriers(
    tasks: &[(Option<&str>, &Value)],
    node_uuid: Option<&str>,
) -> [Carrier; 3] {
    [
        ("telecom", "电信"),
        ("unicom", "联通"),
        ("mobile", "移动"),
    ]
    .map(|(id, name)| {
        let mut carrier = Carrier {
            id,
            name,
            latency_ms: None,
            loss_percent: None,
        };

        // 优先使用明确关联当前节点的任务，再用未指定节点的任务补缺。
        for scoped in [true, false] {
            for &(_, task) in tasks {
                let task_node = get_id(
                    task,
                    &[
                        "node_uuid",
                        "client_uuid",
                        "server_uuid",
                        "node_id",
                        "client_id",
                        "server_id",
                    ],
                );

                match task_node.as_deref() {
                    Some(uuid) if scoped && Some(uuid) == node_uuid => {}
                    None if !scoped => {}
                    _ => continue,
                }

                let Some(task_name) = get_str(task, &["name", "task_name"]) else {
                    continue;
                };

                if carrier_of(task_name).map(|v| v.0) != Some(id) {
                    continue;
                }

                if carrier.latency_ms.is_none() {
                    carrier.latency_ms =
                        get_f64(task, &["latency", "avg_latency", "ping", "value"]);
                }

                if carrier.loss_percent.is_none() {
                    carrier.loss_percent =
                        get_f64(task, &["loss", "loss_percent", "packet_loss"]);
                }

                if carrier.latency_ms.is_some() && carrier.loss_percent.is_some() {
                    return carrier;
                }
            }
        }

        carrier
    })
}

fn normalize_node(
    node: &Value,
    uuid: Option<&str>,
    tasks: &[(Option<&str>, &Value)],
) -> Value {
    let mem_used = get_u64(node, &["mem_used", "ram_used", "memory_used"]);
    let mem_total = get_u64(node, &["mem_total", "ram_total", "memory_total"]);
    let disk_used = get_u64(node, &["disk_used"]);
    let disk_total = get_u64(node, &["disk_total"]);

    json!({
        "uuid": uuid,
        "name": get_str(node, &["name"]),
        "online": get_online(node),
        "region": get_str(node, &["region", "location"]),
        "os": get_str(node, &["os"]),
        "uptime_seconds": get_u64(node, &["uptime", "uptime_seconds"]),
        "cpu": {
            "usage_percent": get_f64(node, &["cpu_usage", "cpu_percent", "cpu.usage"])
        },
        "memory": {
            "used_bytes": mem_used,
            "total_bytes": mem_total,
            "usage_percent": usage_percent(mem_used, mem_total)
        },
        "disk": {
            "used_bytes": disk_used,
            "total_bytes": disk_total,
            "usage_percent": usage_percent(disk_used, disk_total)
        },
        "network": {
            "total_up_bytes": get_u64(node, &["net_total_up", "network_up", "total_up"]),
            "total_down_bytes": get_u64(node, &["net_total_down", "network_down", "total_down"])
        },
        "carriers": build_carriers(tasks, uuid)
    })
}

// 不透传上游响应正文、请求头或错误信息。
async fn komari_get(
    client: &reqwest::Client,
    url: &str,
    token: Option<&str>,
) -> Option<Value> {
    let mut request = client.get(url).timeout(KOMARI_TIMEOUT);

    if let Some(token) = token {
        request = request.bearer_auth(token);
    }

    let response = request.send().await.ok()?;

    if !response.status().is_success() {
        return None;
    }

    let body = response.bytes().await.ok()?;
    serde_json::from_slice(&body).ok()
}

fn komari_cache() -> &'static Mutex<Option<(Instant, Value)>> {
    CACHE.get_or_init(|| Mutex::new(None))
}

// 只在同步代码中持锁，避免跨 await 持有 MutexGuard。
fn read_komari_cache(fresh_only: bool) -> Option<Value> {
    let cache = komari_cache()
        .lock()
        .unwrap_or_else(|e| e.into_inner());

    let (stored_at, value) = cache.as_ref()?;

    if fresh_only && stored_at.elapsed() >= CACHE_TTL {
        return None;
    }

    Some(value.clone())
}

fn komari_upstream_error() -> Response {
    if let Some(mut value) = read_komari_cache(false) {
        value["stale"] = json!(true);
        value["cached"] = json!(true);
        return Json(value).into_response();
    }

    (
        StatusCode::BAD_GATEWAY,
        Json(json!({
            "configured": true,
            "status": "upstream_error",
            "code": "komari_upstream_error",
            "nodes": []
        })),
    )
        .into_response()
}

pub async fn komari_status() -> Response {
    let Some(base) = env_nonempty("KOMARI_BASE_URL") else {
        return Json(json!({
            "configured": false,
            "status": "not_configured",
            "message": "Komari 未配置：设置 KOMARI_BASE_URL 后启用",
            "nodes": []
        }))
        .into_response();
    };

    if let Some(mut value) = read_komari_cache(true) {
        value["cached"] = json!(true);
        return Json(value).into_response();
    }

    let base = base.trim_end_matches('/');
    let token = env_nonempty("KOMARI_API_TOKEN");

    // 配置了 Token 时禁止明文 HTTP（本机回环除外），避免密钥被截获。
    if token.is_some()
        && base.starts_with("http://")
        && !base.starts_with("http://localhost")
        && !base.starts_with("http://127.0.0.1")
        && !base.starts_with("http://[::1]")
    {
        return (
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "configured": true,
                "status": "upstream_error",
                "code": "komari_insecure_url",
                "message": "KOMARI_BASE_URL 配置了 Token 时必须使用 HTTPS（本机回环除外）",
                "nodes": []
            })),
        )
            .into_response();
    }
    let node_filter = env_nonempty("KOMARI_NODE_UUID");

    // 禁止自动重定向，避免认证信息被发送至其他地址。
    let client = match reqwest::Client::builder()
        .timeout(KOMARI_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .build()
    {
        Ok(client) => client,
        Err(_) => return komari_upstream_error(),
    };

    let nodes_url = format!("{base}/api/nodes");
    let ping_url = format!("{base}/api/task/ping");

    // 并发请求，三网任务失败不影响节点状态。
    let (nodes_result, ping_result) = tokio::join!(
        komari_get(&client, &nodes_url, token.as_deref()),
        komari_get(&client, &ping_url, token.as_deref()),
    );

    let Some(nodes_data) = nodes_result else {
        return komari_upstream_error();
    };

    let Some(items) = extract_items(&nodes_data) else {
        return komari_upstream_error();
    };

    let tasks = ping_result
        .as_ref()
        .and_then(extract_items)
        .unwrap_or_default();

    let nodes: Vec<Value> = items
        .into_iter()
        .filter_map(|(map_uuid, node)| {
            let uuid = get_id(node, &["uuid"])
                .or_else(|| map_uuid.map(str::to_owned))
                .or_else(|| get_id(node, &["id"]));

            if let Some(expected) = node_filter.as_deref() {
                if uuid.as_deref() != Some(expected) {
                    return None;
                }
            }

            Some(normalize_node(node, uuid.as_deref(), &tasks))
        })
        .collect();

    let result = json!({
        "configured": true,
        "status": "ok",
        "stale": false,
        "fetched_at": chrono::Utc::now().to_rfc3339(),
        "nodes": nodes
    });

    // 仅缓存成功结果，不将临时的 cached、stale 标记写回缓存。
    {
        let mut cache = komari_cache()
            .lock()
            .unwrap_or_else(|e| e.into_inner());

        *cache = Some((Instant::now(), result.clone()));
    }

    Json(result).into_response()
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct SubtitleCue {
    pub start_ms: u64,
    pub end_ms: Option<u64>,
    pub text: String,
    pub translation: Option<String>,
    pub kind: &'static str,
}

// 解析 mm:ss、mm:ss.xx、mm:ss.xxx 时间标签。
fn parse_lrc_timestamp(tag: &str) -> Option<u64> {
    let (minutes, rest) = tag.split_once(':')?;
    let (seconds, millis) = match rest.split_once('.') {
        Some((seconds, fraction)) => {
            if !fraction.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }

            let millis = match fraction.len() {
                2 => fraction.parse::<u64>().ok()? * 10,
                3 => fraction.parse::<u64>().ok()?,
                _ => return None,
            };

            (seconds, millis)
        }
        None => (rest, 0),
    };

    if minutes.is_empty()
        || !minutes.bytes().all(|b| b.is_ascii_digit())
        || seconds.len() != 2
        || !seconds.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }

    let minutes = minutes.parse::<u64>().ok()?;
    let seconds = seconds.parse::<u64>().ok()?;

    if seconds >= 60 {
        return None;
    }

    minutes
        .checked_mul(60_000)?
        .checked_add(seconds * 1_000)?
        .checked_add(millis)
}

// 展开多时间标签，忽略元数据和空文本行。
fn parse_lrc_lines(lrc: &str) -> Vec<(u64, String)> {
    let mut lines = Vec::new();

    for line in lrc.trim_start_matches('\u{feff}').lines() {
        let mut rest = line.trim();
        let mut timestamps = Vec::new();

        while let Some(after_open) = rest.strip_prefix('[') {
            let Some((tag, tail)) = after_open.split_once(']') else {
                break;
            };

            if let Some(timestamp) = parse_lrc_timestamp(tag) {
                timestamps.push(timestamp);
            } else if !matches!(
                tag.split(':').next().unwrap_or_default().to_ascii_lowercase().as_str(),
                "ti" | "ar" | "al" | "by" | "offset" | "length" | "re" | "ve" | "au" | "lr"
            ) {
                // 非已知元数据标签：保留歌词正文中的方括号内容。
                break;
            }

            rest = tail.trim_start();
        }

        let text = rest.trim();
        if text.is_empty() {
            continue;
        }

        for timestamp in timestamps {
            lines.push((timestamp, text.to_owned()));
        }
    }

    lines.sort_by_key(|(timestamp, _)| *timestamp);
    lines
}

pub fn parse_lrc(lrc: &str, translation: Option<&str>) -> Vec<SubtitleCue> {
    // 按毫秒时间戳精确对齐翻译。
    let translations: std::collections::HashMap<u64, String> = translation
        .map(parse_lrc_lines)
        .unwrap_or_default()
        .into_iter()
        .collect();

    let mut cues: Vec<SubtitleCue> = parse_lrc_lines(lrc)
        .into_iter()
        .map(|(start_ms, text)| SubtitleCue {
            start_ms,
            end_ms: None,
            text,
            translation: translations.get(&start_ms).cloned(),
            kind: "lyric",
        })
        .collect();

    // 结束时间取下一个严格更大的开始时间，同时间戳多行不产生零时长。
    for i in 0..cues.len() {
        cues[i].end_ms = cues[i + 1..]
            .iter()
            .map(|c| c.start_ms)
            .find(|&t| t > cues[i].start_ms);
    }

    cues
}

pub async fn subtitle_lyrics(Path(id): Path<String>) -> Response {
    let id = match id.parse::<i64>() {
        Ok(id) if id > 0 => id,
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": "Invalid song ID",
                    "code": "invalid_song_id"
                })),
            )
                .into_response();
        }
    };

    let v = match crate::services::netease_service::NeteaseService::new()
        .fetch_lyrics(id)
        .await
    {
        Ok(v) => v,
        Err(_) => {
            return (
                StatusCode::BAD_GATEWAY,
                Json(json!({
                    "error": "Failed to fetch lyrics",
                    "code": "lyrics_fetch_failed"
                })),
            )
                .into_response();
        }
    };

    // 上游字段缺失、类型不符或为 null 时按无歌词处理。
    let lrc = v
        .pointer("/lrc/lyric")
        .and_then(Value::as_str)
        .unwrap_or_default();

    let translation = v.pointer("/tlyric/lyric").and_then(Value::as_str);

    let cues = parse_lrc(lrc, translation);

    if cues.is_empty() {
        return Json(json!({
            "song_id": id,
            "source": "netease",
            "code": "no_lyrics",
            "cues": []
        }))
        .into_response();
    }

    Json(json!({
        "song_id": id,
        "source": "netease",
        "cues": cues
    }))
    .into_response()
}

pub async fn subtitle_character() -> Response {
    // 未配置、JSON 无效或根节点不是数组时使用空配置。
    let config = std::env::var("HUB_CHARACTER_LINES_JSON")
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());

    let Some(Value::Array(items)) = config else {
        return Json(json!({
            "configured": false,
            "lines": []
        }))
        .into_response();
    };

    let lines: Vec<Value> = items
        .iter()
        .filter_map(|item| {
            let text = item.get("text")?.as_str()?.trim();
            if text.is_empty() {
                return None;
            }

            // mood 供前端角色及 Bug 彩蛋切图。
            let mood = item
                .get("mood")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|mood| !mood.is_empty())
                .unwrap_or("normal");

            let duration_ms = item
                .get("duration_ms")
                .and_then(Value::as_u64)
                .unwrap_or(3_000);

            Some(json!({
                "text": text,
                "mood": mood,
                "duration_ms": duration_ms
            }))
        })
        .collect();

    Json(json!({
        "configured": true,
        "lines": lines
    }))
    .into_response()
}

#[cfg(test)]
mod tests {
    #[test]
    fn parse_lrc_basic() {
        let lrc = "[00:01.50]第一行\n[00:03.250]第二行";
        let cues = super::parse_lrc(lrc, None);

        assert_eq!(cues.len(), 2);
        assert_eq!(
            cues[0],
            super::SubtitleCue {
                start_ms: 1_500,
                end_ms: Some(3_250),
                text: "第一行".to_owned(),
                translation: None,
                kind: "lyric",
            }
        );
        assert_eq!(cues[1].start_ms, 3_250);
        assert_eq!(cues[1].end_ms, None);
        assert_eq!(cues[1].text, "第二行");
        assert_eq!(cues[1].kind, "lyric");
    }

    #[test]
    fn parse_lrc_multiple_tags() {
        let lrc = "[01:02.30][00:05][00:12.345]重复歌词";
        let cues = super::parse_lrc(lrc, None);

        assert_eq!(cues.len(), 3);
        assert_eq!(cues[0].start_ms, 5_000);
        assert_eq!(cues[0].end_ms, Some(12_345));
        assert_eq!(cues[1].start_ms, 12_345);
        assert_eq!(cues[1].end_ms, Some(62_300));
        assert_eq!(cues[2].start_ms, 62_300);
        assert_eq!(cues[2].end_ms, None);
        assert!(cues.iter().all(|cue| cue.text == "重复歌词"));
    }

    #[test]
    fn parse_lrc_ignores_metadata() {
        let lrc = "\
[ti:歌曲名称]
[ar:歌手]
[al:专辑]
[offset:500]
[by:制作者]
[00:00.00]
[00:01.00]   
[00:02.00]有效歌词
无时间标签";

        let cues = super::parse_lrc(lrc, None);

        assert_eq!(cues.len(), 1);
        assert_eq!(cues[0].start_ms, 2_000);
        assert_eq!(cues[0].text, "有效歌词");
        assert_eq!(cues[0].end_ms, None);
    }

    #[test]
    fn parse_lrc_translation_alignment() {
        let lrc = "[00:01.50]Hello\n[00:03]World\n[00:05.00]Goodbye";
        let translation = "\
[00:05.000]再见
[00:01.500]你好
[00:08.00]多余翻译";

        let cues = super::parse_lrc(lrc, Some(translation));

        assert_eq!(cues.len(), 3);
        assert_eq!(cues[0].translation.as_deref(), Some("你好"));
        assert_eq!(cues[1].translation, None);
        assert_eq!(cues[2].translation.as_deref(), Some("再见"));
    }

    #[test]
    fn parse_lrc_empty_input() {
        assert!(super::parse_lrc("", None).is_empty());
        assert!(super::parse_lrc("  \n\t\n", None).is_empty());
        assert!(super::parse_lrc("[ti:歌曲]\n[ar:歌手]", None).is_empty());
        assert!(super::parse_lrc("", Some("[00:01]仅有翻译")).is_empty());
    }

    #[test]
    fn carrier_of_three_networks() {
        for (name, expected) in [
            ("中国电信", "telecom"),
            ("中国联通", "unicom"),
            ("中国移动", "mobile"),
        ] {
            let (carrier, _) = super::carrier_of(name)
                .unwrap_or_else(|| panic!("未识别运营商：{name}"));

            assert_eq!(carrier, expected, "运营商映射错误：{name}");
        }
    }
}
