"use client";
import { startTransition, useActionState, type FormEvent } from "react";

/** Like useActionState, but what was typed stays after an error. React clears the form otherwise. */
export function useKeptForm<T>(action: (state: Awaited<T>, form: FormData) => Promise<T>, initial: Awaited<T>, isError: (state: Awaited<T>) => boolean) {
  const [state, run, pending] = useActionState(async (before: Awaited<T>, { data, form }: { data: FormData; form: HTMLFormElement }) => {
    const after = await action(before, data);
    if (!isError(after)) form.reset();
    return after;
  }, initial);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    // So that the action knows which button was used.
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    startTransition(() => run({ data: new FormData(form, submitter), form }));
  };
  return [state, onSubmit, pending] as const;
}
