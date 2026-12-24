import { Chess } from "npm:chess.js@1.4.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createHandler } from "./core.mjs";

const url = Deno.env.get("SUPABASE_URL")!;
const secrets = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const key = secrets.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !key) throw new Error("Missing server credentials");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const store = {
  async get(code: string) {
    const { data, error } = await db.from("square_rooms").select("code,version,state,expires_at").eq("code",code).maybeSingle();
    if (error) throw error;
    return data;
  },
  async create(row: object) {
    const { data, error } = await db.rpc("square_create_room", { p_row:row });
    if (error) throw error;
    return data === true;
  },
  async compareAndSwap(row: {code:string,version:number,state:object,expires_at:string}, expected: number) {
    const { data, error } = await db.from("square_rooms").update({
      version:row.version, state:row.state, expires_at:row.expires_at,
    }).eq("code",row.code).eq("version",expected).select("version");
    if (error) throw error;
    return data?.length === 1;
  },
};
// Public room creation and joining use unguessable per-seat tokens, not account JWTs.
// No service secret is sent to the frontend. All mutations are server-authorized.
Deno.serve(createHandler({ Chess, store, onError: (e: Error) => console.error("Room service:", e.message) }));
