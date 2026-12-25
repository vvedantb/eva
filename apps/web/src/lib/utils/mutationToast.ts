import { toast } from "@vvedantb/ui";

export function mutationSuccess(message: string, id: string): void {
  toast.success(message, { id });
}

export function mutationError(message: string, id: string): void {
  toast.error(message, { id });
}

export function withMutationToast<T>(
  promise: Promise<T>,
  success: string,
  error: string,
  id: string,
): Promise<T> {
  return promise
    .then((value) => {
      mutationSuccess(success, id);
      return value;
    })
    .catch((err) => {
      mutationError(error, id);
      throw err;
    });
}

export function catchMutationError<T>(
  promise: Promise<T>,
  error: string | ((cause: Error) => string),
  id: string,
): Promise<T> {
  return promise.catch((err: Error) => {
    mutationError(typeof error === "string" ? error : error(err), id);
    throw err;
  });
}
