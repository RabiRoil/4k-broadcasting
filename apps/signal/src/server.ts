import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

type ClientRole = "host" | "viewer";

type SignalMessage =
  | { type: "create-room" }
  | { type: "join-room"; roomId: string }
  | { type: "offer"; roomId: string; targetId: string; sdp: unknown }
  | { type: "answer"; roomId: string; targetId: string; sdp: unknown }
  | { type: "ice-candidate"; roomId: string; targetId: string; candidate: unknown }
  | { type: "leave-room"; roomId: string };

type Client = {
  id: string;
  role?: ClientRole;
  roomId?: string;
  socket: WebSocket;
};

type Room = {
  id: string;
  hostId: string;
  viewers: Set<string>;
};

const port = Number(process.env.PORT ?? 8787);
const server = new WebSocketServer({ port });
const clients = new Map<string, Client>();
const rooms = new Map<string, Room>();

function send(client: Client, payload: unknown): void {
  if (client.socket.readyState === WebSocket.OPEN) {
    client.socket.send(JSON.stringify(payload));
  }
}

function sendTo(clientId: string, payload: unknown): void {
  const client = clients.get(clientId);
  if (client) {
    send(client, payload);
  }
}

function leaveRoom(client: Client): void {
  if (!client.roomId) {
    return;
  }

  const room = rooms.get(client.roomId);
  if (!room) {
    client.roomId = undefined;
    client.role = undefined;
    return;
  }

  if (client.id === room.hostId) {
    for (const viewerId of room.viewers) {
      sendTo(viewerId, { type: "room-closed", roomId: room.id });
      const viewer = clients.get(viewerId);
      if (viewer) {
        viewer.roomId = undefined;
        viewer.role = undefined;
      }
    }
    rooms.delete(room.id);
  } else {
    room.viewers.delete(client.id);
    sendTo(room.hostId, { type: "viewer-left", roomId: room.id, viewerId: client.id });
  }

  client.roomId = undefined;
  client.role = undefined;
}

function handleCreateRoom(client: Client): void {
  leaveRoom(client);

  const roomId = randomUUID().slice(0, 8);
  rooms.set(roomId, { id: roomId, hostId: client.id, viewers: new Set() });
  client.roomId = roomId;
  client.role = "host";

  send(client, { type: "room-created", roomId, hostId: client.id });
}

function handleJoinRoom(client: Client, roomId: string): void {
  const room = rooms.get(roomId);
  if (!room) {
    send(client, { type: "error", code: "room-not-found", roomId });
    return;
  }

  leaveRoom(client);
  room.viewers.add(client.id);
  client.roomId = roomId;
  client.role = "viewer";

  send(client, { type: "room-joined", roomId, viewerId: client.id, hostId: room.hostId });
  sendTo(room.hostId, { type: "viewer-joined", roomId, viewerId: client.id });
}

function relay(client: Client, message: Extract<SignalMessage, { targetId: string }>): void {
  const room = rooms.get(message.roomId);
  if (!room || client.roomId !== room.id) {
    send(client, { type: "error", code: "not-in-room", roomId: message.roomId });
    return;
  }

  const targetIsHost = message.targetId === room.hostId;
  const targetIsViewer = room.viewers.has(message.targetId);
  if (!targetIsHost && !targetIsViewer) {
    send(client, { type: "error", code: "target-not-found", targetId: message.targetId });
    return;
  }

  sendTo(message.targetId, { ...message, senderId: client.id });
}

server.on("connection", (socket) => {
  const client: Client = { id: randomUUID(), socket };
  clients.set(client.id, client);
  send(client, { type: "connected", clientId: client.id });

  socket.on("message", (raw) => {
    let message: SignalMessage;
    try {
      message = JSON.parse(raw.toString()) as SignalMessage;
    } catch {
      send(client, { type: "error", code: "invalid-json" });
      return;
    }

    switch (message.type) {
      case "create-room":
        handleCreateRoom(client);
        break;
      case "join-room":
        handleJoinRoom(client, message.roomId);
        break;
      case "offer":
      case "answer":
      case "ice-candidate":
        relay(client, message);
        break;
      case "leave-room":
        leaveRoom(client);
        break;
      default:
        send(client, { type: "error", code: "unknown-message" });
    }
  });

  socket.on("close", () => {
    leaveRoom(client);
    clients.delete(client.id);
  });
});

console.log(`Signalling server listening on ws://localhost:${port}`);
