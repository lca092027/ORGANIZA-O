import { generateKeyPairSync, randomBytes } from "node:crypto";

const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const publicJwk = pair.publicKey.export({ format: "jwk" });
const privateJwk = pair.privateKey.export({ format: "jwk" });
const publicKey = Buffer.concat([
  Buffer.from([0x04]),
  Buffer.from(publicJwk.x, "base64url"),
  Buffer.from(publicJwk.y, "base64url"),
]).toString("base64url");

console.log("Copie estes valores diretamente para as variáveis do Prisma Console.");
console.log("Não envie a chave privada ou o segredo do agendador por mensagem.");
console.log("");
console.log("VAPID_PUBLIC_KEY=" + publicKey);
console.log("VAPID_PRIVATE_KEY=" + privateJwk.d);
console.log("VAPID_SUBJECT=https://gcppzehn14r6vxj3rfqol7yw.ewr.prisma.build");
console.log("NOTIFICATIONS_CRON_SECRET=" + randomBytes(32).toString("base64url"));
