import { Injectable, NestMiddleware, HttpStatus } from "@nestjs/common";
import type { Request, Response, NextFunction } from "express";

export class InputValidationMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const method = req.method;
    const path = req.path;

    // Skip validation for OPTIONS requests (CORS preflight)
    if (method === "OPTIONS") {
      next();
      return;
    }

    // Only validate POST/PATCH requests with body
    if (method !== "POST" && method !== "PATCH") {
      next();
      return;
    }

    const body = req.body;

    // Session-related validation
    if (path.startsWith("/sessions")) {
      // POST /sessions - CreateSessionDto validation
      if (method === "POST" && path === "/sessions") {
        if (!body.title || typeof body.title !== "string") {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Session title is required and must be a string",
          });
          return;
        }

        if (body.title.length < 1 || body.title.length > 100) {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Session title must be between 1 and 100 characters",
          });
          return;
        }
      }

      // PATCH /sessions/:id/config - UpdateSessionConfigDto validation
      if (method === "PATCH" && path.includes("/config")) {
        if (body.tone && typeof body.tone !== "string") {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Tone must be a string",
          });
          return;
        }

        if (body.format && typeof body.format !== "string") {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Format must be a string",
          });
          return;
        }

        if (body.tone && body.tone.length > 50) {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Tone cannot exceed 50 characters",
          });
          return;
        }

        if (body.format && body.format.length > 50) {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Format cannot exceed 50 characters",
          });
          return;
        }
      }
    }

    // Source-related validation
    if (path.startsWith("/sources")) {
      // POST /sources - Source creation validation
      if (method === "POST") {
        const sourceType = body.type;

        if (!sourceType) {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Source type is required",
          });
          return;
        }

        if (sourceType === "github") {
          if (!body.repo || typeof body.repo !== "string") {
            res.status(HttpStatus.BAD_REQUEST).json({
              error: "Validation failed",
              message: "GitHub repository is required",
            });
            return;
          }

          if (body.months && (!Number.isInteger(Number(body.months)) || Number(body.months) < 1)) {
            res.status(HttpStatus.BAD_REQUEST).json({
              error: "Validation failed",
              message: "Months must be a positive integer",
            });
            return;
          }

          if (body.committers && !Number.isInteger(Number(body.committers))) {
            res.status(HttpStatus.BAD_REQUEST).json({
              error: "Validation failed",
              message: "Committers must be an integer",
            });
            return;
          }
        } else if (sourceType === "notion") {
          if (!body.pageId || typeof body.pageId !== "string") {
            res.status(HttpStatus.BAD_REQUEST).json({
              error: "Validation failed",
              message: "Notion page ID is required",
            });
            return;
          }

          if (!body.token || typeof body.token !== "string") {
            res.status(HttpStatus.BAD_REQUEST).json({
              error: "Validation failed",
              message: "Notion token is required",
            });
            return;
          }

          if (body.months && (!Number.isInteger(Number(body.months)) || Number(body.months) < 1)) {
            res.status(HttpStatus.BAD_REQUEST).json({
              error: "Validation failed",
              message: "Months must be a positive integer",
            });
            return;
          }
        }
      }
    }

    // Generation-related validation
    if (path.startsWith("/generation")) {
      if (method === "POST") {
        if (body.mode && !['new', 'refine', 'clarify'].includes(body.mode)) {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Invalid generation mode",
          });
          return;
        }

        if (body.sessionId && typeof body.sessionId !== "string") {
          res.status(HttpStatus.BAD_REQUEST).json({
            error: "Validation failed",
            message: "Session ID must be a string",
          });
          return;
        }
      }
    }

    next();
  }
}
