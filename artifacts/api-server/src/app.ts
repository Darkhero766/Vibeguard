import { stagingAccess } from "./lib/stagingAccess";
import express, { type Express, type Request } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
// Cache the browser's preflight permission only. The authenticated responses
// still go through requireAuth on every read and the client uses no-store.
const allowedOrigin=process.env.VIBESANE_DEPLOYMENT_ENV==="staging"
  ? "https://vibesane-phase12-staging-web.onrender.com" : "*";
app.options(["/api/protection", "/api/github/app/repos"], cors({ origin: allowedOrigin, maxAge: 300 }));
app.options("/api/workspace/:view", cors({ origin: allowedOrigin, maxAge: 300 }));
app.use(cors({origin:allowedOrigin}));
app.use(
  express.json({
    limit: "2mb",
    verify: (req: Request, _res, buffer) => {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer);
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: "256kb" }));

// Render health check / root endpoint.
app.get("/", (_req, res) => {
  res.status(200).json({ status: "ok", service: "vibeguard-api" });
});

app.use(stagingAccess);
app.use("/api", router);

export default app;
