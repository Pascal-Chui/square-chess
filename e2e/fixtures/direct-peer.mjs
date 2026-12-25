// Deterministic transport for browser tests only. The app still runs its real
// host/guest Wire protocol, chess validation, and acknowledgement handling.
// No cloud signaling, STUN, TURN, or Internet connection is required.
class Emitter {
  listeners = new Map();
  on(name, callback) {
    const callbacks = this.listeners.get(name) ?? [];
    this.listeners.set(name, [...callbacks, callback]);
    return this;
  }
  emit(name, ...args) {
    for (const callback of this.listeners.get(name) ?? []) callback(...args);
  }
}
class Connection extends Emitter {
  open = false;
  constructor(owner, peer) { super(); this.owner = owner; this.peer = peer; }
  ready() { this.open = true; this.emit("open"); }
  send(data) {
    if (!this.open) throw Error("Connection closed");
    this.owner.send({kind:"data", dst:this.peer, data});
  }
  close(notify = true) {
    if (!this.open) return;
    this.open = false;
    if (notify && this.owner.socket.readyState === 1) this.owner.send({kind:"close", dst:this.peer});
    this.emit("close");
  }
}
export default class Peer extends Emitter {
  connections = new Map();
  constructor(id = "test-peer-" + crypto.randomUUID()) {
    super();
    this.id = id;
    this.socket = new WebSocket("ws://127.0.0.1:4174/__square_peer_test?id=" + encodeURIComponent(id));
    this.socket.onopen = () => this.emit("open", id);
    this.socket.onmessage = event => {
      const {kind, src, data} = JSON.parse(event.data);
      if (kind === "connect") {
        const connection = new Connection(this,src);
        this.connections.set(src,connection);
        this.emit("connection",connection);
        this.send({kind:"ack",dst:src});
        connection.ready();
      } else if (kind === "ack") this.connections.get(src)?.ready();
      else if (kind === "data") this.connections.get(src)?.emit("data",data);
      else if (kind === "close") this.connections.get(src)?.close(false);
    };
  }
  send(message) { this.socket.send(JSON.stringify(message)); }
  connect(id) {
    const connection = new Connection(this,id);
    this.connections.set(id,connection);
    this.send({kind:"connect",dst:id});
    return connection;
  }
  destroy() {
    for (const connection of this.connections.values()) connection.close();
    this.socket.close();
  }
}
