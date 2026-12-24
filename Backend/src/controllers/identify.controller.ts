import fs from "fs/promises";
import { Request, Response } from "express";
import { AppError } from "../lib/errors";
import * as identification from "../services/identification.service";

function extractSceneWindow(body: { startTime?: number; endTime?: number }) {
  if (body.startTime === undefined && body.endTime === undefined) return undefined;
  return {
    startTime: body.startTime,
    endTime: body.endTime
  };
}

export async function upload(req: Request, res: Response) {
  if (!req.file) throw new AppError(400, "Choose an MP4, MOV, or WEBM video.", "VALIDATION_ERROR");
  try {
    const window = extractSceneWindow(req.body || {});
    const job = await identification.createFileJob(req.file, req.user?.id, window);
    res.status(202).json(job);
  } catch (error) {
    await fs.rm(req.file.path, { force: true });
    throw error;
  }
}

export async function url(req: Request, res: Response) {
  const window = extractSceneWindow(req.body || {});
  res.status(202).json(await identification.createUrlJob(req.body.url, req.user?.id, window));
}

export async function status(req: Request, res: Response) {
  res.json(await identification.getStatus(req.params.jobId));
}

export async function results(req: Request, res: Response) {
  res.json(await identification.getResults(req.params.jobId));
}
