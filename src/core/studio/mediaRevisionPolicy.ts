import type { StudioStageView, StudioWorkflowView, StudioReviewItem } from "./multiPersonWorkflow";

export const MAX_MEDIA_REVISIONS = 2;

type MediaStage = Pick<StudioStageView, "stage_run_id" | "stage_type" | "state" | "reviews" | "outputs">;
export type RevisionTarget = { stageId: string; reviewId: string; mediaId: string };

export function pendingActiveMediaReview(stage?: MediaStage | null): StudioReviewItem | null {
  if (!stage || stage.state !== "awaiting_review" || !["audio", "fusion"].includes(stage.stage_type)) return null;
  const active = new Set((stage.outputs ?? []).filter(output => output.is_active === true).map(output => output.media_id));
  return [...(stage.reviews ?? [])].reverse().find(item =>
    item.decision === "pending" && active.has(item.media_id) && Boolean(item.review_item_id)
  ) ?? null;
}

export function mediaRevisionCount(stage?: MediaStage | null): number {
  return new Set((stage?.reviews ?? []).filter(item => item.decision === "revise")
    .map(item => item.media_id || item.review_item_id).filter(Boolean)).size;
}

export function canReviseMedia(stage?: MediaStage | null): boolean {
  return Boolean(pendingActiveMediaReview(stage)) && mediaRevisionCount(stage) < MAX_MEDIA_REVISIONS;
}

export function revisionTargets(stages: MediaStage[]): RevisionTarget[] {
  return stages.filter(canReviseMedia).map(stage => {
    const pending = pendingActiveMediaReview(stage)!;
    return { stageId: stage.stage_run_id, reviewId: pending.review_item_id, mediaId: pending.media_id };
  });
}

const changed = "An output changed or reached its revision limit. The current workflow has been refreshed; review it before continuing.";

export async function openMediaRevisions(options: {
  workflowId: string;
  targets: RevisionTarget[];
  load: (workflowId: string) => Promise<StudioWorkflowView>;
  revise: (reviewId: string) => Promise<StudioWorkflowView>;
  onWorkflow: (workflow: StudioWorkflowView) => void;
  onRevised: (stageId: string) => void;
  isActive: () => boolean;
}): Promise<number> {
  const { workflowId, targets, load, revise, onWorkflow, onRevised, isActive } = options;
  const matches = (workflow: StudioWorkflowView, target: RevisionTarget) => {
    const stage = workflow.stages.find(item => item.stage_run_id === target.stageId);
    const pending = pendingActiveMediaReview(stage);
    return workflow.workflow_id === workflowId && canReviseMedia(stage) &&
      pending?.review_item_id === target.reviewId && pending.media_id === target.mediaId;
  };
  if (!targets.length || new Set(targets.map(target => target.stageId)).size !== targets.length) return 0;
  let completed = 0;
  try {
    let canonical = await load(workflowId);
    if (!isActive()) return 0;
    onWorkflow(canonical);
    if (targets.some(target => !matches(canonical, target))) throw new Error(changed);
    for (const target of targets) {
      if (!isActive()) return completed;
      canonical = await load(workflowId);
      if (!isActive()) return completed;
      onWorkflow(canonical);
      if (!matches(canonical, target)) throw new Error(changed);
      canonical = await revise(target.reviewId);
      completed++;
      if (!isActive()) return completed;
      onRevised(target.stageId);
      onWorkflow(canonical);
    }
    canonical = await load(workflowId);
    if (isActive()) onWorkflow(canonical);
    return completed;
  } catch (error) {
    if (isActive()) {
      try {
        const canonical = await load(workflowId);
        if (isActive()) onWorkflow(canonical);
      } catch { /* preserve original error */ }
    }
    throw new Error((completed ? completed + " revision(s) opened; remaining outputs were not changed. " : "") +
      (error instanceof Error ? error.message : "Revision could not be opened."));
  }
}
