import { useState } from "react"
import { MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useRetryJob, useCancelJob, useRerunJob, useDeleteJob } from "@/api/mutations"
import type { Job } from "@/api/types"

interface Props {
  job: Job
  onView: () => void
}

const TERMINAL_STATUSES = new Set(["done", "failed", "cancelled"])

export function JobRowActions({ job, onView }: Props) {
  const retry = useRetryJob()
  const cancel = useCancelJob()
  const rerun = useRerunJob()
  const del = useDeleteJob()
  const [confirmDelete, setConfirmDelete] = useState<null | { purge: boolean }>(null)

  const isActive = !TERMINAL_STATUSES.has(job.status as string)
  const anyPending = retry.isPending || cancel.isPending || rerun.isPending || del.isPending

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        className="h-6 text-xs px-2"
        onClick={onView}
      >View</Button>
      {job.status === "failed" && (
        <Button
          variant="ghost"
          size="sm"
          className="h-6 text-xs px-2 text-amber-400 hover:text-amber-300"
          disabled={retry.isPending}
          onClick={() => retry.mutate(job.id)}
        >Retry</Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 text-muted-foreground"
            disabled={anyPending}
            aria-label="More actions"
          >
            <MoreHorizontal className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            disabled={!isActive}
            onClick={() => cancel.mutate(job.id)}
            className="text-xs"
          >
            Cancel
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => rerun.mutate(job.id)}
            className="text-xs"
          >
            Rerun (new job)
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setConfirmDelete({ purge: false })}
            className="text-xs"
          >
            Delete row
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => setConfirmDelete({ purge: true })}
            className="text-xs text-red-400 focus:text-red-300"
          >
            Delete + purge files
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={!!confirmDelete}
        onOpenChange={(o) => { if (!o) setConfirmDelete(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this job?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDelete?.purge
                ? "Removes the job row AND the on-disk render dir + uploaded source file. Cannot be undone."
                : "Removes the job row from the database. On-disk renders and source file are kept."}
              <div className="mt-2 font-mono text-xs text-muted-foreground">{job.id}</div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => {
                if (confirmDelete) {
                  del.mutate({ jobId: job.id, purge: confirmDelete.purge })
                  setConfirmDelete(null)
                }
              }}
            >
              {confirmDelete?.purge ? "Delete + purge" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
