import { useState, useRef, useCallback, useEffect } from "react";

// ─── CONFIG ───────────────────────────────────────────────────────────────────
// Change this to your backend URL when deployed
const API_BASE = "http://localhost:3001";

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const categoryIcons = {
  Seating: "🛋️", Tables: "🪑", Lighting: "💡", Storage: "📚",
  Bedroom: "🛏️", Decor: "🖼️", Rugs: "🟫", Other: "🪴", default: "🪴"
};

const tagConfig = {
  branded: { accent: "#c084fc", bg: "#1a0a2e", label: "💎 BRANDED", sublabel: "Premium quality" },
  local:   { accent: "#34d399", bg: "#0a1f18", label: "📍 NEARBY",  sublabel: "Closest to you" },
  best:    { accent: "#fbbf24", bg: "#1f1600", label: "⭐ BEST BUY", sublabel: "Best value" },
};

function distanceLabel(km) {
  if (!km) return null;
  return km < 1 ? `${Math.round(km * 1000)}m away` : `${km}km away`;
}

function confidenceBadge(conf) {
  const map = { exact: ["🎯 EXACT MATCH", "#22c55e"], high: ["🔍 HIGH MATCH", "#84cc16"], medium: ["~ SIMILAR", "#f59e0b"] };
  return map[conf] || map.medium;
}

// ─── CROP CANVAS ──────────────────────────────────────────────────────────────
function cropCanvas(imgEl, bbox) {
  const canvas = document.createElement("canvas");
  const nw = imgEl.naturalWidth, nh = imgEl.naturalHeight;
  const x = (bbox.x / 100) * nw, y = (bbox.y / 100) * nh;
  const w = (bbox.w / 100) * nw, h = (bbox.h / 100) * nh;
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d").drawImage(imgEl, x, y, w, h, 0, 0, w, h);
  return canvas;
}

function downloadCrop(imgEl, item) {
  const canvas = cropCanvas(imgEl, item.bbox);
  const a = document.createElement("a");
  a.download = `${item.name.replace(/\s+/g, "_")}_crop.jpg`;
  a.href = canvas.toDataURL("image/jpeg", 0.92);
  a.click();
}

// ─── COMPONENTS ───────────────────────────────────────────────────────────────

function OptionCard({ opt, type }) {
  const t = tagConfig[type];
  const [conf, confColor] = confidenceBadge(opt.match_confidence);

  return (
    <div style={{
      background: `linear-gradient(135deg, ${t.bg}, #0d0d14)`,
      border: `1px solid ${t.accent}44`,
      borderRadius: 14, padding: 22,
      boxShadow: `0 0 30px ${t.accent}0d`,
    }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
        <div style={{ flex: 1, marginRight: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
            <span style={{
              padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700,
              background: t.accent + "22", color: t.accent, letterSpacing: 1
            }}>{t.label}</span>
            <span style={{
              padding: "2px 7px", borderRadius: 4, fontSize: 9,
              background: confColor + "22", color: confColor, letterSpacing: 1
            }}>{conf}</span>
          </div>
          <div style={{ fontWeight: 800, fontSize: 15, color: "#f0f0e8", lineHeight: 1.3 }}>{opt.name}</div>
          {opt.brand && opt.brand !== opt.name && (
            <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>by {opt.brand}</div>
          )}
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{ fontSize: 21, fontWeight: 900, color: t.accent }}>{opt.price}</div>
          {opt.rating && (
            <div style={{ fontSize: 11, color: "#666", marginTop: 2 }}>
              {"★".repeat(Math.floor(opt.rating))}{"☆".repeat(5 - Math.floor(opt.rating))} {opt.rating}
            </div>
          )}
        </div>
      </div>

      {/* Info grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
        {[
          { icon: "🚚", label: "Delivery", val: opt.delivery || "Contact store" },
          { icon: "🏪", label: "Store", val: opt.store_name || "Online" },
        ].map(info => (
          <div key={info.label} style={{
            background: "rgba(0,0,0,0.3)", borderRadius: 8, padding: "9px 11px",
            border: "1px solid #1a1a2e"
          }}>
            <div style={{ fontSize: 9, color: "#555", letterSpacing: 1 }}>{info.icon} {info.label.toUpperCase()}</div>
            <div style={{ fontSize: 12, color: "#ccc", marginTop: 2 }}>{info.val}</div>
          </div>
        ))}
      </div>

      {/* Address */}
      <div style={{
        background: "rgba(0,0,0,0.3)", borderRadius: 8, padding: "9px 12px",
        border: "1px solid #1a1a2e", marginBottom: 10,
        display: "flex", justifyContent: "space-between", alignItems: "flex-start"
      }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 9, color: "#555", letterSpacing: 1, marginBottom: 2 }}>📍 ADDRESS</div>
          <div style={{ fontSize: 12, color: "#bbb" }}>{opt.address || "See website"}</div>
        </div>
        {opt.distance_km && (
          <div style={{
            padding: "3px 8px", borderRadius: 20, background: "#34d39922",
            color: "#34d399", fontSize: 10, fontWeight: 700, flexShrink: 0, marginLeft: 8
          }}>{distanceLabel(opt.distance_km)}</div>
        )}
      </div>

      {/* Note */}
      {opt.note && (
        <div style={{
          background: `${t.accent}0d`, border: `1px solid ${t.accent}22`,
          borderRadius: 8, padding: "8px 12px", marginBottom: 14,
          fontSize: 12, color: "#999", fontStyle: "italic"
        }}>💬 {opt.note}</div>
      )}

      {/* CTA */}
      <a href={opt.link || "#"} target="_blank" rel="noopener noreferrer"
        style={{
          display: "block", textAlign: "center", padding: "11px 20px",
          background: `linear-gradient(135deg, ${t.accent}, ${t.accent}bb)`,
          borderRadius: 8, color: "#000", textDecoration: "none",
          fontWeight: 900, fontSize: 12, letterSpacing: 1,
          boxShadow: `0 4px 18px ${t.accent}33`, cursor: "pointer",
          transition: "transform 0.15s",
        }}
        onMouseOver={e => e.currentTarget.style.transform = "translateY(-2px)"}
        onMouseOut={e => e.currentTarget.style.transform = "translateY(0)"}
      >
        VIEW & BUY →
      </a>
    </div>
  );
}

function NearbyStores({ stores }) {
  if (!stores?.length) return null;
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ fontSize: 10, color: "#555", letterSpacing: 2, marginBottom: 10 }}>
        📍 NEARBY STORES ({stores.length} found)
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {stores.slice(0, 4).map((s, i) => (
          <a key={i} href={s.mapsUrl || "#"} target="_blank" rel="noopener noreferrer"
            style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              padding: "10px 13px", borderRadius: 8, border: "1px solid #1a1a2e",
              background: "#080812", textDecoration: "none", cursor: "pointer",
              transition: "border-color 0.2s"
            }}
            onMouseOver={e => e.currentTarget.style.borderColor = "#34d399"}
            onMouseOut={e => e.currentTarget.style.borderColor = "#1a1a2e"}
          >
            <div>
              <div style={{ fontSize: 12, color: "#d8d8d0", fontWeight: 700 }}>{s.name}</div>
              <div style={{ fontSize: 10, color: "#555", marginTop: 2 }}>{s.address?.split(",").slice(0, 2).join(",")}</div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0, marginLeft: 8 }}>
              {s.rating && <div style={{ fontSize: 11, color: "#fbbf24" }}>★ {s.rating}</div>}
              <div style={{
                fontSize: 10, marginTop: 2,
                color: s.isOpen ? "#34d399" : "#ef4444"
              }}>{s.isOpen === true ? "OPEN" : s.isOpen === false ? "CLOSED" : ""}</div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

function LensMatches({ lensMatches }) {
  if (!lensMatches?.exact?.length && !lensMatches?.products?.length) return null;
  const matches = [...(lensMatches.exact || []), ...(lensMatches.products || [])].slice(0, 4);
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ fontSize: 10, color: "#555", letterSpacing: 2, marginBottom: 10 }}>
        🔍 IMAGE MATCHES ({lensMatches.exact?.length || 0} exact, {lensMatches.products?.length || 0} products)
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {matches.map((m, i) => (
          <a key={i} href={m.link} target="_blank" rel="noopener noreferrer"
            style={{
              display: "flex", alignItems: "center", gap: 8,
              padding: "7px 10px", borderRadius: 8, border: "1px solid #1a1a2e",
              background: "#080812", textDecoration: "none", maxWidth: 200,
              transition: "border-color 0.2s"
            }}
            onMouseOver={e => e.currentTarget.style.borderColor = "#c084fc"}
            onMouseOut={e => e.currentTarget.style.borderColor = "#1a1a2e"}
          >
            {m.thumbnail && <img src={m.thumbnail} alt="" style={{ width: 36, height: 36, objectFit: "cover", borderRadius: 4 }} />}
            <div>
              <div style={{ fontSize: 10, color: "#aaa", lineHeight: 1.3 }}>{m.title?.slice(0, 40)}...</div>
              {m.price && <div style={{ fontSize: 10, color: "#fbbf24", marginTop: 2 }}>{m.price.text || m.price.value}</div>}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function FurnishAI() {
  const [stage, setStage] = useState("upload");
  const [image, setImage] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [results, setResults] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [activeTab, setActiveTab] = useState("local"); // default local first (location priority)
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState("");
  const [error, setError] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState("idle"); // idle|requesting|granted|denied
  const [apiStatus, setApiStatus] = useState(null);
  const fileRef = useRef();
  const imgRef = useRef();
  const canvasRef = useRef();

  // Check API health on mount
  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then(r => r.json())
      .then(d => setApiStatus(d))
      .catch(() => setApiStatus(null));
  }, []);

  // Request GPS location
  const requestLocation = useCallback(() => {
    setLocationStatus("requesting");
    navigator.geolocation.getCurrentPosition(
      pos => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocationStatus("granted");
        console.log(`[GPS] ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`);
      },
      err => {
        setLocationStatus("denied");
        console.warn("[GPS] Denied:", err.message);
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  }, []);

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImage(file);
    setImageUrl(URL.createObjectURL(file));
    setError(null);
    // Auto-request location when image is selected
    if (locationStatus === "idle") requestLocation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file?.type.startsWith("image/")) return;
    setImage(file);
    setImageUrl(URL.createObjectURL(file));
    setError(null);
    if (locationStatus === "idle") requestLocation();
  };

  // Draw bounding boxes on canvas overlay
  const drawBboxes = useCallback(() => {
    if (!imgRef.current || !canvasRef.current || !results?.items) return;
    const img = imgRef.current;
    const canvas = canvasRef.current;
    canvas.width = img.offsetWidth;
    canvas.height = img.offsetHeight;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    results.items.forEach(item => {
      const { x, y, w, h } = item.bbox;
      const px = (x / 100) * canvas.width, py = (y / 100) * canvas.height;
      const pw = (w / 100) * canvas.width, ph = (h / 100) * canvas.height;
      const isSel = selectedItem?.id === item.id;

      ctx.strokeStyle = isSel ? "#fbbf24" : "rgba(255,255,255,0.5)";
      ctx.lineWidth = isSel ? 2.5 : 1.5;
      ctx.strokeRect(px, py, pw, ph);
      if (isSel) {
        ctx.fillStyle = "rgba(251,191,36,0.1)";
        ctx.fillRect(px, py, pw, ph);
      }
      // Label
      const label = (categoryIcons[item.category] || "📦") + " " + item.name;
      ctx.font = `bold ${isSel ? 12 : 10}px monospace`;
      const tw = ctx.measureText(label).width + 10;
      ctx.fillStyle = isSel ? "#fbbf24" : "rgba(255,255,255,0.85)";
      ctx.fillRect(px, Math.max(0, py - 18), tw, 18);
      ctx.fillStyle = "#000";
      ctx.fillText(label, px + 5, Math.max(13, py - 4));
    });
  }, [results, selectedItem]);

  useEffect(() => { drawBboxes(); }, [drawBboxes]);

  const runScan = async () => {
    if (!image) return;
    setAnalyzing(true);
    setStage("analyzing");
    setProgress(5);
    setProgressMsg("Connecting to server...");
    setError(null);

    try {
      const formData = new FormData();
      formData.append("image", image);
      if (userLocation?.lat) {
        formData.append("lat", userLocation.lat.toString());
        formData.append("lng", userLocation.lng.toString());
      }

      // Step progress updates
      const steps = [
        [10, "Scanning room with Claude Vision..."],
        [25, "Identifying furniture items..."],
        [40, "Cropping items for image matching..."],
        [55, "Running Google Lens reverse search..."],
        [70, "Finding nearby stores via GPS..."],
        [82, "Searching prices on Google Shopping + Daraz..."],
        [92, "Synthesizing options with AI..."],
      ];
      let stepIdx = 0;
      const progressTimer = setInterval(() => {
        if (stepIdx < steps.length) {
          setProgress(steps[stepIdx][0]);
          setProgressMsg(steps[stepIdx][1]);
          stepIdx++;
        }
      }, 3500);

      const response = await fetch(`${API_BASE}/api/pipeline`, {
        method: "POST",
        body: formData,
      });

      clearInterval(progressTimer);

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || `Server error ${response.status}`);
      }

      const data = await response.json();
      setProgress(100);
      setProgressMsg("Complete!");

      setTimeout(() => {
        setResults(data);
        setSelectedItem(data.items?.[0]);
        setActiveTab("local"); // show local/nearby first
        setStage("results");
        setAnalyzing(false);
      }, 500);

    } catch (err) {
      setAnalyzing(false);
      setStage("upload");
      setError(`Scan failed: ${err.message}. Make sure the backend server is running on ${API_BASE}`);
      console.error("[SCAN]", err);
    }
  };

  const reset = () => {
    setStage("upload"); setImage(null); setImageUrl(null);
    setResults(null); setSelectedItem(null); setError(null); setProgress(0);
  };

  const S = { // shared styles
    card: { background: "#0a0a14", border: "1px solid #1a1a2e", borderRadius: 10, padding: "10px 14px" },
  };

  return (
    <div style={{ minHeight: "100vh", background: "#07070f", color: "#e8e8e0", fontFamily: "'Courier New', monospace", overflow: "hidden" }}>
      {/* ── HEADER ── */}
      <div style={{
        borderBottom: "1px solid #1a1a2e", padding: "14px 28px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        background: "#07070f",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 34, height: 34, borderRadius: 8,
            background: "linear-gradient(135deg, #c084fc, #fbbf24)",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 17
          }}>🏠</div>
          <div>
            <div style={{ fontWeight: 900, fontSize: 17, letterSpacing: 2, color: "#fbbf24" }}>FURNISH.AI</div>
            <div style={{ fontSize: 9, color: "#444", letterSpacing: 3 }}>SCAN · MATCH · SHOP LOCALLY</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* API status */}
          {apiStatus && (
            <div style={{ display: "flex", gap: 6 }}>
              {Object.entries(apiStatus.apis || {}).map(([k, v]) => (
                <div key={k} style={{
                  padding: "3px 8px", borderRadius: 4, fontSize: 9,
                  background: v ? "#22c55e18" : "#ef444418",
                  color: v ? "#22c55e" : "#ef4444",
                  border: `1px solid ${v ? "#22c55e33" : "#ef444433"}`
                }}>{k.replace(/_/g, " ").toUpperCase()} {v ? "✓" : "✗"}</div>
              ))}
            </div>
          )}
          {/* Location */}
          <div style={{
            padding: "5px 12px", borderRadius: 20, fontSize: 10, cursor: "pointer",
            border: `1px solid ${locationStatus === "granted" ? "#34d399" : "#444"}`,
            color: locationStatus === "granted" ? "#34d399" : "#666",
            background: locationStatus === "granted" ? "#34d39910" : "transparent",
          }} onClick={requestLocation}>
            {locationStatus === "granted" ? "📍 GPS ON" : locationStatus === "requesting" ? "📍..." : "📍 ENABLE GPS"}
          </div>
          {stage === "results" && (
            <button onClick={reset} style={{
              background: "none", border: "1px solid #333", color: "#888",
              padding: "5px 14px", cursor: "pointer", fontFamily: "monospace",
              fontSize: 11, letterSpacing: 1, borderRadius: 4,
            }}>← NEW SCAN</button>
          )}
        </div>
      </div>

      {/* ── UPLOAD ── */}
      {stage === "upload" && (
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          justifyContent: "center", minHeight: "calc(100vh - 64px)", padding: 32
        }}>
          {error && (
            <div style={{
              maxWidth: 560, width: "100%", marginBottom: 20,
              padding: "12px 16px", borderRadius: 8,
              background: "#ef444415", border: "1px solid #ef4444",
              color: "#ef4444", fontSize: 12
            }}>{error}</div>
          )}

          {!apiStatus && (
            <div style={{
              maxWidth: 560, width: "100%", marginBottom: 20, padding: "12px 16px",
              borderRadius: 8, background: "#f59e0b15", border: "1px solid #f59e0b", color: "#f59e0b", fontSize: 11
            }}>
              ⚠️ Backend not detected at {API_BASE} — start the server with <code>npm run dev</code>
            </div>
          )}

          <div style={{ textAlign: "center", marginBottom: 40, maxWidth: 560 }}>
            <h1 style={{
              fontSize: 32, fontWeight: 900, margin: 0,
              background: "linear-gradient(135deg, #c084fc, #fbbf24)",
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent"
            }}>Scan Any Room</h1>
            <p style={{ color: "#777", marginTop: 10, lineHeight: 1.8, fontSize: 14 }}>
              Upload a room photo → AI identifies every furniture item → finds you exact image matches via Google Lens → shows nearest stores to your GPS location.
            </p>
          </div>

          <div
            onDrop={handleDrop} onDragOver={e => e.preventDefault()}
            onClick={() => fileRef.current.click()}
            style={{
              width: "100%", maxWidth: 520, borderRadius: 14, cursor: "pointer",
              border: imageUrl ? "2px solid #c084fc" : "2px dashed #2a2a3a",
              padding: imageUrl ? 0 : "56px 32px",
              textAlign: "center", background: imageUrl ? "none" : "rgba(192,132,252,0.02)",
              overflow: "hidden", position: "relative", transition: "all 0.3s"
            }}
          >
            {imageUrl ? (
              <>
                <img src={imageUrl} alt="room" style={{ width: "100%", maxHeight: 340, objectFit: "cover", display: "block", borderRadius: 12 }} />
                <div style={{
                  position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  opacity: 0, transition: "opacity 0.2s", borderRadius: 12,
                }}
                  onMouseOver={e => e.currentTarget.style.opacity = 1}
                  onMouseOut={e => e.currentTarget.style.opacity = 0}
                ><span style={{ color: "#fff", fontSize: 13 }}>Click to change</span></div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 44, marginBottom: 14 }}>📸</div>
                <div style={{ color: "#777", fontSize: 14 }}>Drop your room photo here or click to browse</div>
                <div style={{ color: "#444", fontSize: 11, marginTop: 8 }}>JPG · PNG · WEBP up to 15MB</div>
              </>
            )}
            <input ref={fileRef} type="file" accept="image/*" onChange={handleImageUpload} style={{ display: "none" }} />
          </div>

          {/* Location status */}
          {locationStatus === "granted" && userLocation && (
            <div style={{ marginTop: 12, fontSize: 11, color: "#34d399" }}>
              📍 Location ready: {userLocation.lat.toFixed(4)}, {userLocation.lng.toFixed(4)} — nearby stores will be GPS-accurate
            </div>
          )}
          {locationStatus === "denied" && (
            <div style={{ marginTop: 12, fontSize: 11, color: "#f59e0b" }}>
              ⚠️ Location denied — nearby store results won't be GPS-accurate
            </div>
          )}

          {imageUrl && (
            <button onClick={runScan} style={{
              marginTop: 22, padding: "13px 44px",
              background: "linear-gradient(135deg, #c084fc, #fbbf24)",
              border: "none", borderRadius: 8, color: "#000",
              fontFamily: "monospace", fontWeight: 900, fontSize: 14, letterSpacing: 2,
              cursor: "pointer", boxShadow: "0 0 28px rgba(192,132,252,0.3)",
              transition: "transform 0.2s",
            }}
              onMouseOver={e => e.target.style.transform = "scale(1.04)"}
              onMouseOut={e => e.target.style.transform = "scale(1)"}
            >
              🚀 SCAN FURNITURE
            </button>
          )}

          {/* Feature pills */}
          <div style={{ display: "flex", gap: 10, marginTop: 36, flexWrap: "wrap", justifyContent: "center" }}>
            {[
              "🧠 Claude Vision AI", "🔍 Google Lens Image Match",
              "📍 GPS Nearby Stores", "🛒 Google Shopping + Daraz",
              "✂️ Crop Export"
            ].map(f => (
              <div key={f} style={{
                padding: "5px 12px", borderRadius: 20,
                border: "1px solid #1a1a2e", color: "#555", fontSize: 11
              }}>{f}</div>
            ))}
          </div>
        </div>
      )}

      {/* ── ANALYZING ── */}
      {stage === "analyzing" && (
        <div style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          justifyContent: "center", minHeight: "calc(100vh - 64px)", padding: 32
        }}>
          <style>{`@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}`}</style>
          <div style={{ fontSize: 64, marginBottom: 24, animation: "spin 4s linear infinite" }}>🔍</div>
          <h2 style={{ fontSize: 22, fontWeight: 900, color: "#fbbf24", letterSpacing: 2, margin: 0 }}>
            SCANNING ROOM...
          </h2>
          <div style={{ color: "#555", fontSize: 12, marginTop: 8, marginBottom: 28, minHeight: 20 }}>
            {progressMsg}
          </div>
          <div style={{ width: 400, maxWidth: "90vw", height: 6, background: "#1a1a2e", borderRadius: 3, overflow: "hidden" }}>
            <div style={{
              height: "100%", borderRadius: 3,
              width: `${progress}%`,
              background: "linear-gradient(90deg, #c084fc, #fbbf24)",
              transition: "width 0.6s ease"
            }} />
          </div>
          <div style={{ color: "#333", fontSize: 11, marginTop: 8 }}>{Math.round(progress)}%</div>
          <div style={{ marginTop: 28, fontSize: 11, color: "#444", maxWidth: 360, textAlign: "center", lineHeight: 1.7 }}>
            Running full pipeline: Claude Vision → crop items → Google Lens exact match → GPS nearby stores → price search
          </div>
        </div>
      )}

      {/* ── RESULTS ── */}
      {stage === "results" && results && (
        <div style={{ display: "flex", height: "calc(100vh - 64px)" }}>

          {/* Left: Image + bbox canvas */}
          <div style={{ flex: "0 0 48%", position: "relative", background: "#04040a", overflow: "hidden" }}>
            <div style={{ position: "relative", width: "100%", height: "100%" }}>
              <img
                ref={imgRef}
                src={imageUrl}
                alt="room"
                onLoad={drawBboxes}
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
              />
              <canvas
                ref={canvasRef}
                onClick={e => {
                  if (!imgRef.current) return;
                  const rect = imgRef.current.getBoundingClientRect();
                  const mx = ((e.clientX - rect.left) / rect.width) * 100;
                  const my = ((e.clientY - rect.top) / rect.height) * 100;
                  const hit = results.items.find(item => {
                    const { x, y, w, h } = item.bbox;
                    return mx >= x && mx <= x + w && my >= y && my <= y + h;
                  });
                  if (hit) { setSelectedItem(hit); setActiveTab("local"); }
                }}
                style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", cursor: "crosshair" }}
              />
            </div>

            {/* Item chips */}
            <div style={{
              position: "absolute", bottom: 0, left: 0, right: 0,
              background: "linear-gradient(transparent, rgba(0,0,0,0.92))",
              padding: "28px 14px 14px", display: "flex", gap: 6, flexWrap: "wrap"
            }}>
              {results.items.map(item => (
                <button key={item.id}
                  onClick={() => { setSelectedItem(item); setActiveTab("local"); }}
                  style={{
                    padding: "5px 11px", borderRadius: 20, cursor: "pointer",
                    fontFamily: "monospace", fontSize: 10,
                    border: `1px solid ${selectedItem?.id === item.id ? "#fbbf24" : "#2a2a3a"}`,
                    background: selectedItem?.id === item.id ? "rgba(251,191,36,0.12)" : "rgba(0,0,0,0.7)",
                    color: selectedItem?.id === item.id ? "#fbbf24" : "#777",
                    transition: "all 0.2s",
                  }}
                >
                  {categoryIcons[item.category] || "📦"} {item.name}
                </button>
              ))}
            </div>

            {/* Processing time */}
            {results.processingTimeSeconds && (
              <div style={{
                position: "absolute", top: 10, right: 10,
                padding: "3px 9px", borderRadius: 4, background: "rgba(0,0,0,0.7)",
                border: "1px solid #1a1a2e", color: "#444", fontSize: 10
              }}>⏱ {results.processingTimeSeconds}s</div>
            )}
          </div>

          {/* Right: Options panel */}
          <div style={{ flex: "0 0 52%", overflow: "auto", background: "#09090f", borderLeft: "1px solid #1a1a2e" }}>
            {selectedItem && (
              <div style={{ padding: "22px 26px" }}>

                {/* Item header */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 26 }}>{categoryIcons[selectedItem.category] || "📦"}</span>
                      <div>
                        <div style={{ fontWeight: 900, fontSize: 18, color: "#f0f0e8" }}>{selectedItem.name}</div>
                        <div style={{ fontSize: 10, color: "#555", letterSpacing: 1, marginTop: 2 }}>
                          {selectedItem.style?.toUpperCase()} · {selectedItem.material?.toUpperCase()} · {selectedItem.color?.toUpperCase()}
                        </div>
                      </div>
                    </div>
                    {/* Crop download button */}
                    <button
                      onClick={() => imgRef.current && downloadCrop(imgRef.current, selectedItem)}
                      title="Download cropped item"
                      style={{
                        padding: "7px 12px", borderRadius: 6, border: "1px solid #2a2a3a",
                        background: "rgba(0,0,0,0.5)", color: "#888", cursor: "pointer",
                        fontFamily: "monospace", fontSize: 11, flexShrink: 0,
                        transition: "all 0.2s"
                      }}
                      onMouseOver={e => { e.currentTarget.style.borderColor = "#c084fc"; e.currentTarget.style.color = "#c084fc"; }}
                      onMouseOut={e => { e.currentTarget.style.borderColor = "#2a2a3a"; e.currentTarget.style.color = "#888"; }}
                    >✂️ EXPORT CROP</button>
                  </div>

                  {/* Item description */}
                  <div style={{
                    marginTop: 10, padding: "8px 12px", borderRadius: 6,
                    background: "#080812", border: "1px solid #1a1a2e",
                    fontSize: 11, color: "#666", fontStyle: "italic"
                  }}>
                    {selectedItem.description}
                  </div>
                </div>

                {/* Tab switcher — LOCAL FIRST */}
                <div style={{
                  display: "grid", gridTemplateColumns: "1fr 1fr 1fr",
                  gap: 3, marginBottom: 18, background: "#060610", borderRadius: 10, padding: 3
                }}>
                  {["local", "branded", "best"].map(tab => {
                    const t = tagConfig[tab];
                    return (
                      <button key={tab}
                        onClick={() => setActiveTab(tab)}
                        style={{
                          padding: "9px 6px", borderRadius: 8, border: "none",
                          cursor: "pointer", fontFamily: "monospace",
                          fontWeight: 700, fontSize: 10, letterSpacing: 1,
                          background: activeTab === tab ? t.bg : "transparent",
                          color: activeTab === tab ? t.accent : "#444",
                          borderBottom: activeTab === tab ? `2px solid ${t.accent}` : "2px solid transparent",
                          transition: "all 0.2s"
                        }}
                      >{t.label}</button>
                    );
                  })}
                </div>

                {/* Selected option card */}
                {selectedItem.options?.[activeTab] ? (
                  <OptionCard opt={selectedItem.options[activeTab]} type={activeTab} />
                ) : (
                  <div style={{ padding: 24, textAlign: "center", color: "#444", fontSize: 12, border: "1px dashed #1a1a2e", borderRadius: 10 }}>
                    {selectedItem.errors?.length > 0
                      ? `⚠️ Could not fetch ${activeTab} option — check backend logs`
                      : "No data for this option"}
                  </div>
                )}

                {/* Google Lens matches */}
                <LensMatches lensMatches={selectedItem.lensMatches} />

                {/* Nearby stores */}
                <NearbyStores stores={selectedItem.nearbyStores} />

                {/* Quick compare */}
                {selectedItem.options && (
                  <div style={{ marginTop: 22 }}>
                    <div style={{ fontSize: 9, color: "#444", letterSpacing: 2, marginBottom: 10 }}>QUICK COMPARE</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 7 }}>
                      {["local", "branded", "best"].map(tab => {
                        const opt = selectedItem.options[tab];
                        const t = tagConfig[tab];
                        if (!opt) return null;
                        return (
                          <div key={tab} onClick={() => setActiveTab(tab)} style={{
                            background: activeTab === tab ? t.bg : "#060610",
                            border: `1px solid ${activeTab === tab ? t.accent : "#1a1a2e"}`,
                            borderRadius: 9, padding: "11px 9px", cursor: "pointer",
                            textAlign: "center", transition: "all 0.2s"
                          }}>
                            <div style={{ fontSize: 9, color: t.accent, letterSpacing: 1, marginBottom: 4 }}>{t.sublabel.toUpperCase()}</div>
                            <div style={{ fontWeight: 800, color: "#e8e8e0", fontSize: 13 }}>{opt.price}</div>
                            <div style={{ fontSize: 9, color: "#444", marginTop: 3 }}>{opt.delivery || "—"}</div>
                            {opt.distance_km && (
                              <div style={{ fontSize: 9, color: "#34d399", marginTop: 3 }}>{distanceLabel(opt.distance_km)}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* All items list */}
                <div style={{ marginTop: 24, borderTop: "1px solid #1a1a2e", paddingTop: 18 }}>
                  <div style={{ fontSize: 9, color: "#444", letterSpacing: 2, marginBottom: 10 }}>
                    ALL ITEMS ({results.items.length}) — {results.room_type}
                  </div>
                  {results.items.map(item => (
                    <div key={item.id}
                      onClick={() => { setSelectedItem(item); setActiveTab("local"); }}
                      style={{
                        display: "flex", justifyContent: "space-between", alignItems: "center",
                        padding: "9px 13px", borderRadius: 8, cursor: "pointer", marginBottom: 5,
                        background: selectedItem?.id === item.id ? "rgba(251,191,36,0.06)" : "#060610",
                        border: `1px solid ${selectedItem?.id === item.id ? "#fbbf24" : "#1a1a2e"}`,
                        transition: "all 0.2s"
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                        <span style={{ fontSize: 16 }}>{categoryIcons[item.category] || "📦"}</span>
                        <div>
                          <div style={{ fontSize: 12, color: "#d0d0c8" }}>{item.name}</div>
                          <div style={{ fontSize: 9, color: "#444", marginTop: 1 }}>{item.category} · {item.style}</div>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        {item.options?.local?.price && (
                          <div style={{ fontSize: 11, color: "#34d399" }}>{item.options.local.price}</div>
                        )}
                        <div style={{ fontSize: 9, color: "#444", marginTop: 1 }}>
                          {item.lensMatches?.exact?.length > 0 ? "🎯 exact match" : "🔍 matched"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Errors (debug) */}
                {selectedItem.errors?.length > 0 && (
                  <details style={{ marginTop: 16 }}>
                    <summary style={{ fontSize: 10, color: "#444", cursor: "pointer" }}>
                      {selectedItem.errors.length} pipeline warning(s)
                    </summary>
                    <div style={{ marginTop: 8, fontSize: 10, color: "#555", lineHeight: 1.7 }}>
                      {selectedItem.errors.map((e, i) => (
                        <div key={i}>⚠️ {e.step}: {e.error}</div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
