import React from "react";
import { createRoot } from "react-dom/client";
import { MonitorPlay, PlugZap, Volume2 } from "lucide-react";
import "./styles.css";

type ServerMessage =
  | { type: "connected"; clientId: string }
  | { type: "room-joined"; roomId: string; viewerId: string; hostId: string }
  | { type: "offer"; roomId: string; senderId: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice-candidate"; roomId: string; senderId: string; candidate: RTCIceCandidateInit }
  | { type: "room-closed"; roomId: string }
  | { type: "error"; code: string; roomId?: string };

type ViewerStats = {
  bitrateMbps: number;
  framesPerSecond: number;
  frameSize: string;
  packetsLost: number;
  jitterMs: number;
  connectionState: string;
  iceState: string;
};

const defaultSignalUrl = import.meta.env.VITE_SIGNAL_URL ?? "ws://localhost:8787";
const iceServers: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

function getQueryParam(name: string): string {
  const params = new URLSearchParams(window.location.search);
  return params.get(name) ?? "";
}

function getInitialRoomId(): string {
  return getQueryParam("room");
}

function getInitialSignalUrl(): string {
  return getQueryParam("signal") || defaultSignalUrl;
}

function App() {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const socketRef = React.useRef<WebSocket | null>(null);
  const peerRef = React.useRef<RTCPeerConnection | null>(null);
  const autoJoinAttemptedRef = React.useRef(false);
  const lastInboundSampleRef = React.useRef<{ bytesReceived: number; timestamp: number } | null>(null);
  const [signalUrl, setSignalUrl] = React.useState(getInitialSignalUrl);
  const [roomId, setRoomId] = React.useState(getInitialRoomId);
  const [status, setStatus] = React.useState("Idle");
  const [playbackBlocked, setPlaybackBlocked] = React.useState(false);
  const [hasRemoteAudio, setHasRemoteAudio] = React.useState(false);
  const [stats, setStats] = React.useState<ViewerStats>({
    bitrateMbps: 0,
    framesPerSecond: 0,
    frameSize: "0x0",
    packetsLost: 0,
    jitterMs: 0,
    connectionState: "new",
    iceState: "new"
  });

  async function handleOffer(message: Extract<ServerMessage, { type: "offer" }>) {
    const socket = socketRef.current;
    if (!socket) {
      return;
    }

    const peer = new RTCPeerConnection({ iceServers });
    peerRef.current = peer;

    peer.ontrack = (event) => {
      const [stream] = event.streams;
      if (videoRef.current && stream) {
        videoRef.current.srcObject = stream;
        videoRef.current.muted = false;
        setHasRemoteAudio(stream.getAudioTracks().length > 0);
        void videoRef.current.play().then(() => setPlaybackBlocked(false)).catch(() => setPlaybackBlocked(true));
      }
    };

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socket.send(
          JSON.stringify({
            type: "ice-candidate",
            roomId: message.roomId,
            targetId: message.senderId,
            candidate: event.candidate.toJSON()
          })
        );
      }
    };

    peer.onconnectionstatechange = () => {
      setStatus(`WebRTC ${peer.connectionState}`);
      setStats((current) => ({ ...current, connectionState: peer.connectionState }));
    };

    peer.oniceconnectionstatechange = () => {
      setStats((current) => ({ ...current, iceState: peer.iceConnectionState }));
    };

    await peer.setRemoteDescription(message.sdp);
    const answer = await peer.createAnswer();
    await peer.setLocalDescription(answer);
    socket.send(JSON.stringify({ type: "answer", roomId: message.roomId, targetId: message.senderId, sdp: answer }));
  }

  function joinRoom() {
    peerRef.current?.close();
    socketRef.current?.close();
    setStatus("Connecting to signalling server");

    const socket = new WebSocket(signalUrl);
    socketRef.current = socket;

    socket.onopen = () => {
      setStatus("Joining room");
      socket.send(JSON.stringify({ type: "join-room", roomId }));
    };

    socket.onmessage = async (event) => {
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === "room-joined") {
        setStatus("Waiting for host offer");
      } else if (message.type === "offer") {
        setStatus("Negotiating media");
        await handleOffer(message);
      } else if (message.type === "ice-candidate") {
        await peerRef.current?.addIceCandidate(message.candidate);
      } else if (message.type === "room-closed") {
        peerRef.current?.close();
        setStatus("Room closed");
      } else if (message.type === "error") {
        setStatus(`Error: ${message.code}`);
      }
    };

    socket.onerror = () => setStatus("Signalling connection failed");
    socket.onclose = () => setStatus((current) => (current.startsWith("WebRTC") ? current : "Disconnected"));
  }

  async function playStream() {
    try {
      videoRef.current!.muted = false;
      await videoRef.current!.play();
      setPlaybackBlocked(false);
      setStatus("Playing stream");
    } catch (error) {
      setStatus(`Playback blocked: ${String(error)}`);
    }
  }

  React.useEffect(() => {
    const interval = window.setInterval(async () => {
      const peer = peerRef.current;
      if (!peer) {
        return;
      }

      const report = await peer.getStats();
      for (const entry of report.values()) {
        const candidate = entry as RTCStats & {
          type: string;
          kind?: string;
          mediaType?: string;
          bytesReceived?: number;
          framesPerSecond?: number;
          frameWidth?: number;
          frameHeight?: number;
          packetsLost?: number;
          jitter?: number;
        };

        if (candidate.type !== "inbound-rtp" || (candidate.kind ?? candidate.mediaType) !== "video") {
          continue;
        }

        const previous = lastInboundSampleRef.current;
        const bytesReceived = candidate.bytesReceived ?? 0;
        const timestamp = candidate.timestamp;
        const bitrateMbps = previous
          ? ((bytesReceived - previous.bytesReceived) * 8) / ((timestamp - previous.timestamp) / 1000) / 1_000_000
          : 0;
        lastInboundSampleRef.current = { bytesReceived, timestamp };

        setStats({
          bitrateMbps: Math.max(0, bitrateMbps),
          framesPerSecond: candidate.framesPerSecond ?? 0,
          frameSize: `${candidate.frameWidth ?? 0}x${candidate.frameHeight ?? 0}`,
          packetsLost: candidate.packetsLost ?? 0,
          jitterMs: (candidate.jitter ?? 0) * 1000,
          connectionState: peer.connectionState,
          iceState: peer.iceConnectionState
        });
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  React.useEffect(() => {
    if (!autoJoinAttemptedRef.current && roomId.trim()) {
      autoJoinAttemptedRef.current = true;
      joinRoom();
    }
  }, []);

  return (
    <main className="shell">
      <section className="toolbar" aria-label="Connection controls">
        <div className="brand">
          <MonitorPlay aria-hidden="true" />
          <span>4K Broadcast</span>
        </div>
        <input value={signalUrl} onChange={(event) => setSignalUrl(event.target.value)} aria-label="Signalling URL" />
        <input value={roomId} onChange={(event) => setRoomId(event.target.value)} aria-label="Room ID" placeholder="Room ID" />
        <button type="button" onClick={joinRoom} disabled={!roomId.trim()} title="Join room">
          <PlugZap aria-hidden="true" />
          Join
        </button>
        {playbackBlocked ? (
          <button type="button" onClick={playStream} title="Play stream audio">
            <Volume2 aria-hidden="true" />
            Play
          </button>
        ) : null}
        <span className="status">{status}</span>
      </section>
      <section className="diagnostics" aria-label="Stream diagnostics">
        <span>{stats.connectionState}</span>
        <span>ICE {stats.iceState}</span>
        <span>{hasRemoteAudio ? "Audio on" : "Audio off"}</span>
        <span>{stats.bitrateMbps.toFixed(1)} Mbps</span>
        <span>{stats.framesPerSecond.toFixed(0)} FPS</span>
        <span>{stats.frameSize}</span>
        <span>{stats.jitterMs.toFixed(0)} ms jitter</span>
        <span>{stats.packetsLost} lost</span>
      </section>
      <video ref={videoRef} className="player" autoPlay playsInline controls />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
