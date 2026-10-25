// Import first in every script: Next.js loads .env.local itself, plain tsx does not.
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
