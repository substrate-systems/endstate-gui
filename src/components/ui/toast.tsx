import React from "react"
import { Toaster as Sonner, toast } from "sonner"
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"

/** When each message came. One that waits for the person is not here. */
const came = new Map<string | number, number>()
/** A message can come together with the page that it is about. */
const TOGETHER = 500

/** Closes the messages of the page before, when a person goes to another one. */
export function closeEarlierToasts() {
  for (const [id, at] of came) {
    if (Date.now() - at < TOGETHER) continue
    came.delete(id)
    toast.dismiss(id)
  }
}

type ToastType = "info" | "success" | "warning" | "error"

/**
 * `id` makes repeat reports of one problem update a single toast instead of
 * stacking copies (Sonner replaces a toast that has the same id). `duration` is
 * for a message that takes longer to read, in milliseconds. One that `stays` waits until the person closes it.
 */
export function showToast(message: string, type: ToastType = "info", options: { id?: string; duration?: number; stays?: boolean; action?: { label: string; onClick: () => void } } = {}) {
  const duration = options.stays ? Infinity : options.duration ?? (type === "warning" || type === "error" ? 5000 : 3000)
  
  // Use Sonner's dismissible pattern: pass a function that receives the toast ID
  const toastOptions = {
    duration,
    dismissible: true,
    ...(options.stays ? { closeButton: true } : {}),
    ...(options.id ? { id: options.id } : {}),
    // A click on the action closes a toast. One that stays is still there after it.
    ...(options.action ? { action: { label: options.action.label, onClick: (event: React.MouseEvent) => {
      if (options.stays) event.preventDefault()
      options.action?.onClick()
    } } } : {}),
  }

  let toastId: string | number
  switch (type) {
    case "success":
      toastId = toast.success(message, toastOptions)
      break
    case "error":
      toastId = toast.error(message, toastOptions)
      break
    case "warning":
      toastId = toast.warning(message, toastOptions)
      break
    default:
      toastId = toast.info(message, toastOptions)
      break
  }
  
  if (options.stays) came.delete(toastId)
  else came.set(toastId, Date.now())
  return toastId
}

export function useToast() {
  return { showToast }
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}

      <Sonner
        // Below the bar, over the heading. No page has a button there, and the buttons of a page are all at its lower edge.
        position="top-center"
        offset={64}
        style={{ "--width": "440px" } as React.CSSProperties}
        closeButton={false}
        className="endstate-sonner"
        icons={{
          success: <CircleCheckIcon className="size-4 text-success" />,
          info: <InfoIcon className="size-4 text-primary" />,
          warning: <TriangleAlertIcon className="size-4 text-warning" />,
          error: <OctagonXIcon className="size-4 text-danger" />,
          loading: <Loader2Icon className="size-4 animate-spin text-muted-foreground" />,
        }}
        toastOptions={{
          classNames: {
            toast:
              "!bg-popover !text-popover-foreground !border !border-border shadow-lg rounded-lg px-4 py-3 cursor-default select-none touch-pan-y",
            title: "text-sm font-medium leading-5",
            description: "text-sm !text-muted-foreground leading-5",
            success: "!border-l-2 !border-l-success",
            error: "!border-l-2 !border-l-danger",
            warning: "!border-l-2 !border-l-warning",
            info: "!border-l-2 !border-l-primary",
          },
        }}
      />
    </>
  )
}
