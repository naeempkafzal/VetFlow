import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const COST = 16_384;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_LENGTH = 32;
const MAXMEM = 64 * 1024 * 1024;
const DUMMY_SALT = Buffer.from("6f7a6c9e0c73d33e2c5aa8b8dba04150", "hex");
let dummyHashPromise;

async function derive(password, salt) {
  return Buffer.from(await scrypt(password, salt, KEY_LENGTH, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELISM,
    maxmem: MAXMEM,
  }));
}

export async function hashPassword(password) {
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") < 12 || Buffer.byteLength(password, "utf8") > 1024) {
    throw new Error("Operator passwords must contain 12 to 1024 UTF-8 bytes.");
  }
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `scrypt$${COST}$${BLOCK_SIZE}$${PARALLELISM}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

async function getDummyHash() {
  dummyHashPromise ??= derive(randomBytes(32).toString("hex"), DUMMY_SALT);
  return dummyHashPromise;
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== "string" || Buffer.byteLength(password, "utf8") > 1024) return false;
  const parts = typeof encodedHash === "string" ? encodedHash.split("$") : [];
  const validFormat = parts.length === 6
    && parts[0] === "scrypt"
    && Number(parts[1]) === COST
    && Number(parts[2]) === BLOCK_SIZE
    && Number(parts[3]) === PARALLELISM;

  if (!validFormat) {
    const dummy = await getDummyHash();
    const candidate = await derive(password, DUMMY_SALT);
    timingSafeEqual(candidate, dummy);
    return false;
  }

  try {
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    if (salt.length !== 16 || expected.length !== KEY_LENGTH) {
      const dummy = await getDummyHash();
      const candidate = await derive(password, DUMMY_SALT);
      timingSafeEqual(candidate, dummy);
      return false;
    }
    const actual = await derive(password, salt);
    return timingSafeEqual(actual, expected);
  } catch {
    const dummy = await getDummyHash();
    const candidate = await derive(password, DUMMY_SALT);
    timingSafeEqual(candidate, dummy);
    return false;
  }
}
