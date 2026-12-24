import { z } from "zod";

const empty = z.object({}).optional();

/**
 * Parses an optional timestamp expressed in seconds (number or numeric string)
 * or in MM:SS / HH:MM:SS format into seconds.
 */
export function parseTimestampInput(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : Number.NaN;
  }
  if (typeof value !== "string") return Number.NaN;

  const trimmed = value.trim();
  if (!trimmed) return undefined;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }

  const mmss = trimmed.match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/);
  if (mmss) {
    return Number(mmss[1]) * 60 + Number(mmss[2]);
  }

  const hhmmss = trimmed.match(/^(\d+):([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/);
  if (hhmmss) {
    return Number(hhmmss[1]) * 3600 + Number(hhmmss[2]) * 60 + Number(hhmmss[3]);
  }

  return Number.NaN;
}

const optionalTimestamp = (label: string) =>
  z.preprocess(
    parseTimestampInput,
    z
      .number({ invalid_type_error: `${label} must be seconds (e.g. 45) or MM:SS / HH:MM:SS.` })
      .refine((n) => Number.isFinite(n), `${label} must be seconds (e.g. 45) or MM:SS / HH:MM:SS.`)
      .refine((n) => n >= 0, `${label} must be 0 or greater.`)
      .refine((n) => n <= 86400, `${label} cannot exceed 24 hours.`)
      .optional()
  );

function validateWindowRange(
  data: { startTime?: number; endTime?: number },
  ctx: z.RefinementCtx
) {
  if (data.endTime !== undefined && data.endTime <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endTime"],
      message: "End time must be greater than 0."
    });
  }
  if (
    data.startTime !== undefined &&
    data.endTime !== undefined &&
    data.endTime <= data.startTime
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endTime"],
      message: "End time must be greater than start time."
    });
  }
}

export const registerSchema = z.object({
  body: z.object({
    email: z.string().email("Enter a valid email."),
    password: z.string().min(8, "Password must be at least 8 characters."),
    name: z.string().trim().min(1).max(80).optional()
  }),
  query: empty,
  params: empty
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().email("Enter a valid email."),
    password: z.string().min(1, "Password is required.")
  }),
  query: empty,
  params: empty
});

export const uploadSchema = z.object({
  body: z
    .object({
      startTime: optionalTimestamp("Start time"),
      endTime: optionalTimestamp("End time")
    })
    .superRefine(validateWindowRange),
  query: empty,
  params: empty
});

export const urlSchema = z.object({
  body: z
    .object({
      url: z.string().trim().url("Enter a valid URL."),
      startTime: optionalTimestamp("Start time"),
      endTime: optionalTimestamp("End time")
    })
    .superRefine(validateWindowRange),
  query: empty,
  params: empty
});

export const jobParamSchema = z.object({
  body: empty,
  query: empty,
  params: z.object({ jobId: z.string().min(1) })
});

export const imdbParamSchema = z.object({
  body: empty,
  query: empty,
  params: z.object({
    imdbId: z.string().regex(/^tt\d+$/, "Enter a valid IMDb id.")
  })
});

export const descriptionSchema = z.object({
  body: z.object({
    query: z.string().trim().min(5, "Describe the scene in at least 5 characters.").max(500)
  }),
  query: empty,
  params: empty
});

export const watchlistCreateSchema = z.object({
  body: z.object({
    imdbId: z.string().regex(/^tt\d+$/, "Enter a valid IMDb id."),
    status: z.enum(["want", "watched"]).optional()
  }),
  query: empty,
  params: empty
});

export const watchlistPatchSchema = z.object({
  body: z.object({
    status: z.enum(["want", "watched"])
  }),
  query: empty,
  params: z.object({
    imdbId: z.string().regex(/^tt\d+$/, "Enter a valid IMDb id.")
  })
});

export const shareParamSchema = z.object({
  body: empty,
  query: empty,
  params: z.object({ token: z.string().min(8) })
});
