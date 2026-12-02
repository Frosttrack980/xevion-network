import type { Task, TaskCompletion } from '@/lib/supabase';

export function isChannelVerificationTask(task: Pick<Task, 'verification_type'>): boolean {
  return task.verification_type === 'channel_join' || task.verification_type === 'channel_join_request';
}

export function isTaskCompleted(
  task: Pick<Task, 'id' | 'verification_type' | 'verification_channel_id'>,
  completions: Pick<TaskCompletion, 'task_id' | 'channel_id'>[],
): boolean {
  return completions.some(
    (c) =>
      c.task_id === task.id &&
      (task.verification_type !== 'channel_join_request' || c.channel_id === task.verification_channel_id),
  );
}

export function countAvailableTasks(
  tasks: Pick<Task, 'id' | 'verification_type' | 'verification_channel_id'>[],
  completions: Pick<TaskCompletion, 'task_id' | 'channel_id'>[],
): number {
  return tasks.filter((task) => !isTaskCompleted(task, completions)).length;
}

export function isSafeTaskActionUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isTelegramTaskActionUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && (parsed.hostname === 't.me' || parsed.hostname.endsWith('.t.me'));
  } catch {
    return false;
  }
}
