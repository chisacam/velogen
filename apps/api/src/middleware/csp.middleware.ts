import { Injectable, NestMiddleware } from "@nestjs/common";
import type { Request, Response, NextFunction } from "express";

export class ContentSecurityPolicyMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const env = process.env.NODE_ENV || "development";

    // Development mode - more lenient CSP
    if (env === "development") {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; " +
          "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
          "style-src 'self' 'unsafe-inline'; " +
          "img-src 'self' data: https:; " +
          "font-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; " +
          "connect-src 'self' http://localhost:3000 http://localhost:4000; " +
          "frame-ancestors 'self'; " +
          "base-uri 'self'; " +
          "form-action 'self'"
      );
    } else {
      // Production mode - stricter CSP
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; " +
          "script-src 'self'; " +
          "style-src 'self' 'unsafe-inline'; " +
          "img-src 'self' data: https:; " +
          "font-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; " +
          "connect-src 'self' https://api.example.com; " +
          "frame-ancestors 'self'; " +
          "base-uri 'self'; " +
          "form-action 'self'; " +
          "upgrade-insecure-requests"
      );
    }

    next();
  }
}
