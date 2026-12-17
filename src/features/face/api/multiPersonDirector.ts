import { api } from "../../../core/api/client";
import { DIRECTOR_BASE } from "../../../core/config/env";

export type DirectorRunState =
  | "queued"
  | "running"
  | "drafting"
  | "retrieving"
  | "planning"
  | "critiquing"
  | "awaiting_review"
  | "approved"
  | "compiling"
  | "ready"
  | "failed";

export type PlannedParticipant = {
  display_name: string;
  role?: string | null;
  preferred_locale?: string | null;
  persona?: Record<string, any>;
  continuity?: Record<string, any>;
  visual_direction?: Record<string, any>;
  voice_direction?: Record<string, any>;
};

export type PlannedScene = {
  sequence: number;
  title?: string | null;
  purpose?: string | null;
  dialogue?: {sequence:number;kind?:string;speaker_ref?:string;text?:string}[];
  participant_refs?: string[];
};

export type CreativeStoryPlan = {
  title: string;
  logline?: string | null;
  summary?: string | null;
  participants: PlannedParticipant[];
  scenes: PlannedScene[];
  assumptions?: string[];
};

export type CreativeCritique = {
  score: number;
  ready: boolean;
  issues?: string[];
  revision_instructions?: string[];
  continuity_issues?: string[];
  safety_notes?: string[];
};

export type DirectorInterrupt = {
  type?: string;
  run_id?: string;
  thread_id?: string;
  plan?: CreativeStoryPlan | null;
  critique?: CreativeCritique | null;
  revision_count?: number;
  source_locale?: string;
  target_locale?: string;
  source_fingerprint?: string;
};

export type DirectorRunView = {
  run_id: string;
  thread_id: string;
  state: DirectorRunState;
  project_id?: string | null;
  story_id?: string | null;
  workspace?: {
    project_id: string;
    story_id: string;
    title: string;
    participants: {
      participant_id: string;
      display_name?: string | null;
    }[];
    scenes: any[];
  } | null;
  interrupt?: DirectorInterrupt | null;
  errors?: string[];
};

export type RecentStory = {
  story_id: string;
  thread_id?: string | null;
  state: string;
  title: string;
  updated_at: string;
  workflow_id?: string | null;
  workflow_state?: string | null;
  current_stage?: string | null;
  attention_state?: string | null;
  continue_path: string;
};

export type CreativeBriefInput = {
  text: string;
  locale?: string | null;
  desired_duration_seconds?: number | null;
  desired_scene_count?: number | null;
  participant_hints?: Record<string, any>[];
  constraints?: Record<string, any>;
};

export function createDirectorRun(brief: CreativeBriefInput) {
  return api.post<DirectorRunView>(DIRECTOR_BASE, "/api/director/runs", {
    text: brief.text,
    locale: brief.locale ?? null,
    desired_duration_seconds: brief.desired_duration_seconds ?? null,
    desired_scene_count: brief.desired_scene_count ?? null,
    participant_hints: brief.participant_hints ?? [],
    constraints: brief.constraints ?? {},
  });
}

export function getDirectorRun(threadId: string) {
  return api.get<DirectorRunView>(
    DIRECTOR_BASE,
    `/api/director/runs/${encodeURIComponent(threadId)}`
  );
}

export function getRecentStories(limit = 6) {
  const safeLimit = Math.max(1, Math.min(25, Math.trunc(limit || 6)));
  return api.get<RecentStory[]>(
    DIRECTOR_BASE,
    `/api/director/stories/recent?limit=${safeLimit}`
  );
}

export function resumeDirectorRun(
  threadId: string,
  params: { approved: boolean; feedback?: string | null; target_locale?:string; source_fingerprint?:string; localized_turns?:{turn_id:string;speaker:string;source_text:string;text:string}[]; speaker_genders?:Record<string,string> }
) {
  return api.post<DirectorRunView>(
    DIRECTOR_BASE,
    `/api/director/runs/${encodeURIComponent(threadId)}/resume`,
    {
      ...params,
      feedback: params.feedback ?? null,
    }
  );
}

export function directorPlan(run: DirectorRunView | null | undefined) {
  return run?.interrupt?.plan ?? null;
}

export function directorCritique(run: DirectorRunView | null | undefined) {
  return run?.interrupt?.critique ?? null;
}
