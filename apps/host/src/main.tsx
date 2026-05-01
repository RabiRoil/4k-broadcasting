import React from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { CircleStop, Copy, Link, MonitorUp, Play, Radio, RefreshCcw } from "lucide-react";
import "./styles.css";

type CaptureSource = {
  id: string;
  label: string;
  kind: "display" | "window";
};

type EncoderStatus = {
  available: boolean;
  encoderName: string;
  detail: string;
};

type SignalMessage =
  | { type: "connected"; clientId: string }
  | { type: "room-created"; roomId: string; hostId: string }
  | { type: "viewer-joined"; roomId: string; viewerId: string }
  | { type: "answer"; roomId: string; senderId: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice-candidate"; roomId: string; senderId: string; candidate: RTCIceCandidateInit }
  | { type: "viewer-left"; roomId: string; viewerId: string }
  | { type: "error"; code: string };

type HostStats = {
  outboundMbps: number;
  viewerStates: string[];
  queuedViewers: number;
};

type DisplayAudioConstraints = MediaTrackConstraints & {
  systemAudio?: "include" | "exclude";
  suppressLocalAudioPlayback?: boolean;
};

const fallbackSources: CaptureSource[] = [
  { id: "display:primary", label: "Primary display", kind: "display" }
];

const defaultSignalUrl = import.meta.env.VITE_SIGNAL_URL ?? "ws://localhost:8787";
const defaultViewerUrl = import.meta.env.VITE_VIEWER_URL ?? "http://localhost:5173";
const iceServers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

function getQueryParam(name: string): string {
  const params = new URLSearchParams(window.location.search);
  return params.get(name) ?? "";
}

async function callHost<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if ("__TAURI_INTERNALS__" in window) {
    return invoke<T>(command, args);
  }

  if (command === "list_sources") {
    return fallbackSources as T;
  }
  if (command === "get_encoder_status") {
    return { available: false, encoderName: "h264_amf", detail: "Run inside Tauri to probe AMD AMF." } as T;
  }
  return { ok: true } as T;
}

function App() {
  const localVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const socketRef = React.useRef<WebSocket | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const roomIdRef = React.useRef("");
  const pendingViewerIdsRef = React.useRef(new Set<string>());
  const peerConnectionsRef = React.useRef(new Map<string, RTCPeerConnection>());
  const lastOutboundSamplesRef = React.useRef(new Map<string, { bytesSent: number; timestamp: number }>());
  const [sources, setSources] = React.useState<CaptureSource[]>([]);
  const [selectedSourceId, setSelectedSourceId] = React.useState("");
  const [encoderStatus, setEncoderStatus] = React.useState<EncoderStatus | null>(null);
  const [signalUrl, setSignalUrl] = React.useState(() => getQueryParam("signalUrl") || defaultSignalUrl);
  const [publicSignalUrl, setPublicSignalUrl] = React.useState(() => getQueryParam("publicSignalUrl") || defaultSignalUrl);
  const [viewerUrl, setViewerUrl] = React.useState(() => getQueryParam("viewerUrl") || defaultViewerUrl);
  const [roomId, setRoomId] = React.useState("");
  const [viewerCount, setViewerCount] = React.useState(0);
  const [stats, setStats] = React.useState<HostStats>({ outboundMbps: 0, viewerStates: [], queuedViewers: 0 });
  const [capturingAudio, setCapturingAudio] = React.useState(false);
  const [streaming, setStreaming] = React.useState(false);
  const [status, setStatus] = React.useState("Idle");

  const roomLink = roomId
    ? `${viewerUrl}?room=${encodeURIComponent(roomId)}&signal=${encodeURIComponent(publicSignalUrl)}`
    : "";

  async function refresh() {
    setStatus("Checking capture sources and AMF encoder");
    try {
      const [nextSources, nextEncoderStatus] = await Promise.all([
        callHost<CaptureSource[]>("list_sources"),
        callHost<EncoderStatus>("get_encoder_status")
      ]);
      setSources(nextSources);
      setEncoderStatus(nextEncoderStatus);
      setSelectedSourceId((current) => current || nextSources[0]?.id || "");
      setStatus("Ready");
    } catch (error) {
      setEncoderStatus({ available: false, encoderName: "h264_amf", detail: String(error) });
      setSources((current) => (current.length > 0 ? current : fallbackSources));
      setSelectedSourceId((current) => current || fallbackSources[0].id);
      setStatus("Native readiness check failed");
    }
  }

  async function ensureLocalStream() {
    if (streamRef.current) {
      return streamRef.current;
    }

    const audioConstraints: DisplayAudioConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 2 },
      sampleRate: { ideal: 48000 },
      systemAudio: "include",
      suppressLocalAudioPlayback: false
    };

    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 60, max: 60 },
        width: { ideal: 3840 },
        height: { ideal: 2160 }
      },
      audio: audioConstraints
    });

    streamRef.current = stream;
    setCapturingAudio(stream.getAudioTracks().length > 0);
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    for (const track of stream.getTracks()) {
      track.addEventListener("ended", () => {
        void stop();
      });
    }

    return stream;
  }

  async function createOfferForViewer(viewerId: string) {
    const socket = socketRef.current;
    const activeRoomId = roomIdRef.current;
    if (!socket || !activeRoomId) {
      return;
    }

    const stream = streamRef.current;
    if (!stream) {
      pendingViewerIdsRef.current.add(viewerId);
      setStats((current) => ({ ...current, queuedViewers: pendingViewerIdsRef.current.size }));
      setStatus(`Viewer ${viewerId.slice(0, 6)} waiting for capture`);
      return;
    }

    const peer = new RTCPeerConnection({ iceServers });
    peerConnectionsRef.current.set(viewerId, peer);
    setViewerCount(peerConnectionsRef.current.size);

    for (const track of stream.getTracks()) {
      peer.addTrack(track, stream);
    }

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.send(
          JSON.stringify({
            type: "ice-candidate",
            roomId: activeRoomId,
            targetId: viewerId,
            candidate: event.candidate.toJSON()
          })
        );
      }
    };

    peer.onconnectionstatechange = () => {
      if (["closed", "failed", "disconnected"].includes(peer.connectionState)) {
        peerConnectionsRef.current.delete(viewerId);
        lastOutboundSamplesRef.current.delete(viewerId);
        setViewerCount(peerConnectionsRef.current.size);
      }
      setStatus(`Viewer ${viewerId.slice(0, 6)} ${peer.connectionState}`);
    };

    const offer = await peer.createOffer({ offerToReceiveAudio: false, offerToReceiveVideo: false });
    await peer.setLocalDescription(offer);
    socket.send(JSON.stringify({ type: "offer", roomId: activeRoomId, targetId: viewerId, sdp: offer }));
  }

  function createRoom() {
    socketRef.current?.close();
    setStatus("Connecting to signalling server");

    const socket = new WebSocket(signalUrl);
    socketRef.current = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: "create-room" }));
    };

    socket.onmessage = async (event) => {
      const message = JSON.parse(event.data) as SignalMessage;
      if (message.type === "room-created") {
        roomIdRef.current = message.roomId;
        setRoomId(message.roomId);
        setStatus("Room ready");
      } else if (message.type === "viewer-joined") {
        setStatus(`Viewer joined ${message.viewerId.slice(0, 6)}`);
        try {
          await createOfferForViewer(message.viewerId);
        } catch (error) {
          setStatus(`Offer failed: ${String(error)}`);
        }
      } else if (message.type === "answer") {
        await peerConnectionsRef.current.get(message.senderId)?.setRemoteDescription(message.sdp);
      } else if (message.type === "ice-candidate") {
        await peerConnectionsRef.current.get(message.senderId)?.addIceCandidate(message.candidate);
      } else if (message.type === "viewer-left") {
        peerConnectionsRef.current.get(message.viewerId)?.close();
        peerConnectionsRef.current.delete(message.viewerId);
        lastOutboundSamplesRef.current.delete(message.viewerId);
        setViewerCount(peerConnectionsRef.current.size);
      } else if (message.type === "error") {
        setStatus(`Signalling error: ${message.code}`);
      }
    };

    socket.onerror = () => setStatus("Signalling connection failed");
    socket.onclose = () => setStatus((current) => (current === "Room ready" ? "Disconnected" : current));
  }

  async function start() {
    setStatus("Starting screen capture");
    try {
      await callHost("start_stream", { sourceId: selectedSourceId });
      await ensureLocalStream();
      setStreaming(true);
      const viewerIds = [...pendingViewerIdsRef.current];
      pendingViewerIdsRef.current.clear();
      setStats((current) => ({ ...current, queuedViewers: 0 }));
      for (const viewerId of viewerIds) {
        await createOfferForViewer(viewerId);
      }
      setStatus(viewerIds.length > 0 ? "Broadcasting to viewers" : "Capture ready, waiting for viewers");
    } catch (error) {
      setStatus(`Start failed: ${String(error)}`);
    }
  }

  async function stop() {
    setStatus("Stopping capture pipeline");
    for (const peer of peerConnectionsRef.current.values()) {
      peer.close();
    }
    peerConnectionsRef.current.clear();
    pendingViewerIdsRef.current.clear();
    lastOutboundSamplesRef.current.clear();
    setViewerCount(0);
    setStats({ outboundMbps: 0, viewerStates: [], queuedViewers: 0 });
    setCapturingAudio(false);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    await callHost("stop_stream");
    setStreaming(false);
    setStatus("Stopped");
  }

  async function copyRoomLink() {
    if (roomLink) {
      await navigator.clipboard.writeText(roomLink);
      setStatus("Room link copied");
    }
  }

  React.useEffect(() => {
    void refresh();
  }, []);

  React.useEffect(() => {
    const interval = window.setInterval(async () => {
      const samples = await Promise.all(
        [...peerConnectionsRef.current.entries()].map(async ([viewerId, peer]) => {
          const report = await peer.getStats();
          let outboundMbps = 0;

          for (const entry of report.values()) {
            const candidate = entry as RTCStats & {
              type: string;
              kind?: string;
              mediaType?: string;
              bytesSent?: number;
            };

            if (candidate.type !== "outbound-rtp" || (candidate.kind ?? candidate.mediaType) !== "video") {
              continue;
            }

            const previous = lastOutboundSamplesRef.current.get(viewerId);
            const bytesSent = candidate.bytesSent ?? 0;
            const timestamp = candidate.timestamp;
            outboundMbps = previous
              ? ((bytesSent - previous.bytesSent) * 8) / ((timestamp - previous.timestamp) / 1000) / 1_000_000
              : 0;
            lastOutboundSamplesRef.current.set(viewerId, { bytesSent, timestamp });
          }

          return {
            outboundMbps: Math.max(0, outboundMbps),
            state: `${viewerId.slice(0, 6)} ${peer.connectionState}`
          };
        })
      );

      setStats({
        outboundMbps: samples.reduce((total, sample) => total + sample.outboundMbps, 0),
        viewerStates: samples.map((sample) => sample.state),
        queuedViewers: pendingViewerIdsRef.current.size
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  return (
    <main className="host-shell">
      <header className="topbar">
        <div className="brand">
          <MonitorUp aria-hidden="true" />
          <span>4K Broadcast Host</span>
        </div>
        <button type="button" onClick={refresh} title="Refresh devices">
          <RefreshCcw aria-hidden="true" />
          Refresh
        </button>
      </header>

      <section className="control-panel" aria-label="Host controls">
        <label>
          Local signalling
          <input value={signalUrl} onChange={(event) => setSignalUrl(event.target.value)} />
        </label>

        <label>
          Public signalling
          <input value={publicSignalUrl} onChange={(event) => setPublicSignalUrl(event.target.value)} />
        </label>

        <label>
          Public viewer
          <input value={viewerUrl} onChange={(event) => setViewerUrl(event.target.value)} />
        </label>

        <label>
          Source
          <select value={selectedSourceId} onChange={(event) => setSelectedSourceId(event.target.value)}>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.label}
              </option>
            ))}
          </select>
        </label>

        <div className="encoder-status">
          <span>Encoder</span>
          <strong>{encoderStatus?.encoderName ?? "Checking"}</strong>
          <small>{encoderStatus?.detail ?? "Waiting for probe"}</small>
        </div>

        <div className="actions">
          <button type="button" onClick={createRoom} title="Create room">
            <Radio aria-hidden="true" />
            Room
          </button>
          <button type="button" onClick={start} disabled={!selectedSourceId || streaming} title="Start capture">
            <Play aria-hidden="true" />
            Start
          </button>
          <button type="button" onClick={stop} disabled={!streaming} title="Stop capture">
            <CircleStop aria-hidden="true" />
            Stop
          </button>
        </div>
      </section>

      <section className="share-strip" aria-label="Room link">
        <Link aria-hidden="true" />
        <input value={roomLink || "Create a room to generate a viewer link"} readOnly />
        <button type="button" onClick={copyRoomLink} disabled={!roomLink} title="Copy room link">
          <Copy aria-hidden="true" />
          Copy
        </button>
        <span>{viewerCount} viewer{viewerCount === 1 ? "" : "s"}</span>
      </section>

      <video ref={localVideoRef} className="preview" autoPlay muted playsInline />

      <section className="diagnostics" aria-label="Broadcast diagnostics">
        <span>{stats.outboundMbps.toFixed(1)} Mbps out</span>
        <span>{capturingAudio ? "Audio on" : "Audio off"}</span>
        <span>{viewerCount} active</span>
        <span>{stats.queuedViewers} queued</span>
        {stats.viewerStates.length === 0 ? <span>No peer connections</span> : stats.viewerStates.map((viewerState) => <span key={viewerState}>{viewerState}</span>)}
      </section>

      <section className="status-strip" aria-live="polite">
        <span className={streaming ? "dot on" : "dot"} />
        {status}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
