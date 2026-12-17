"use client";
import dynamic from "next/dynamic";

/**
 * Every client component exported from this module's index lands in a chunk that all routes
 * importing the index load (Turbopack), so the edit form loads on demand: only
 * /me/pages/[handle]/edit pays for it (NFR-PERF-7 page weight).
 */
export const PageEditForm = dynamic(() => import("./page-edit-form").then((m) => m.PageEditForm));
