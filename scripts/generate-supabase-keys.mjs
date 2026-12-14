import crypto from "node:crypto";

const secret = process.argv[2] || process.env.JWT_SECRET;
if (!secret || secret.length < 32) {
  console.error("用法: node scripts/generate-supabase-keys.mjs <至少32字符的JWT_SECRET>");
  process.exit(1);
}

function sign(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

const payloadBase = { iss: "supabase", iat: 1734134400, exp: 2051222400 };
const anonKey = sign({ ...payloadBase, role: "anon" });
const serviceRoleKey = sign({ ...payloadBase, role: "service_role" });

console.log(`ANON_KEY=${anonKey}`);
console.log(`SERVICE_ROLE_KEY=${serviceRoleKey}`);
console.log(`NEXT_PUBLIC_SUPABASE_ANON_KEY=${anonKey}`);
console.log(`SUPABASE_SERVICE_ROLE_KEY=${serviceRoleKey}`);
