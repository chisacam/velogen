import { Injectable, NestMiddleware, HttpStatus } from "@nestjs/common";
import type { Request, Response, NextFunction } from "express";

interface RateLimitInfo {
  count: number;
  resetTime: number;
}

const RATE_LIMIT_WINDOW_MS = 60000; // 1 minute window
const RATE_LIMIT_MAX_REQUESTS = 100; // 100 requests per minute

export class RateLimitingMiddleware implements NestMiddleware {
  private readonly requests = new Map<string, RateLimitInfo>();

  private getClientKey(req: Request): string {
    // Use X-Forwarded-For if available (proxy/load balancer)
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string") {
      return forwarded.split(",")[0].trim();
    }
    return req.ip || req.socket.remoteAddress || "unknown";
  }

  use(req: Request, res: Response, next: NextFunction): void {
    const clientKey = this.getClientKey(req);
    const now = Date.now();

    let info = this.requests.get(clientKey);

    // Reset if window has expired
    if (!info || now > info.resetTime) {
      info = {
        count: 1,
        resetTime: now + RATE_LIMIT_WINDOW_MS,
      };
      this.requests.set(clientKey, info);
    } else {
      info.count++;
    }

    // Check rate limit
    if (info.count > RATE_LIMIT_MAX_REQUESTS) {
      res.status(HttpStatus.TOO_MANY_REQUESTS).json({
        error: "Too many requests",
        message: `Rate limit exceeded. Please retry after ${Math.ceil((info.resetTime - now) / 1000)} seconds.`,
        retryAfter: Math.ceil((info.resetTime - now) / 1000),
      });
      return;
    }

    // Update reset time periodically
    if (now > info.resetTime - 10000) {
      info.resetTime = now + RATE_LIMIT_WINDOW_MS;
    }

    next();
  }
}
