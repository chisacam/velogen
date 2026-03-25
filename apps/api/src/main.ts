import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { InputValidationMiddleware } from "./middleware/input-validation.middleware";
import { RateLimitingMiddleware } from "./middleware/rate-limiting.middleware";
import { ContentSecurityPolicyMiddleware } from "./middleware/csp.middleware";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // Security middleware
  const cspMiddleware = new ContentSecurityPolicyMiddleware();
  const rateLimitMiddleware = new RateLimitingMiddleware();
  const inputValidationMiddleware = new InputValidationMiddleware();
  app.use(cspMiddleware.use.bind(cspMiddleware));
  app.use(rateLimitMiddleware.use.bind(rateLimitMiddleware));
  app.use(inputValidationMiddleware.use.bind(inputValidationMiddleware));

  // CORS with whitelist
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",")
    : ["http://localhost:3000", "http://localhost:4000"];
  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  });

  const port = Number.parseInt(process.env.PORT ?? "4000", 10);

  await app.listen(port);
}

void bootstrap();
