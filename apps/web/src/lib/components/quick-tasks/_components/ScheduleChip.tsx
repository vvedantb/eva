import { useState } from "react";
import { IconCalendarClock, IconX } from "@tabler/icons-react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@vvedantb/ui";
import dayjs from "@eva/shared/dates";
import {
  ScheduleDateTimePicker,
  useScheduleDateTime,
} from "@/lib/components/ScheduleDateTimePicker";
import { QUICK_TASK_OPTION_BADGE_CLASS } from "../_utils/optionBadge";

/**
 * The task form's Schedule chip: pick a date and time for the first run. Set,
 * it shows the time and an ✕ to clear it; the form then saves and schedules.
 */
export function ScheduleChip({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (scheduledAt: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const picker = useScheduleDateTime(value ?? undefined);
  return (
    <span className="inline-flex items-center">
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) picker.reset(value ?? undefined);
          setOpen(next);
        }}
      >
        <PopoverTrigger asChild>
          {/* design-check-ignore-next-line — the form's option chip, same trigger as the Tags and Branch chips (`QUICK_TASK_OPTION_BADGE_CLASS`) */}
          <button
            type="button"
            className={QUICK_TASK_OPTION_BADGE_CLASS}
            aria-label={value === null ? "Schedule the run" : "Change the scheduled run"}
          >
            <IconCalendarClock size={14} />
            {value === null ? (
              "Schedule"
            ) : (
              <span className="text-foreground">
                {dayjs(value).format("MMM D, h:mm A")}
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-3">
          <ScheduleDateTimePicker
            selectedDate={picker.selectedDate}
            onDateChange={picker.setSelectedDate}
            time={picker.time}
            onTimeChange={picker.setTime}
            timestamp={picker.timestamp}
            calendarClassName="border rounded-control shadow-none mx-auto"
            showPreview={false}
          />
          <div className="mt-3 flex justify-end">
            <Button
              size="sm"
              disabled={!picker.timestamp}
              onClick={() => {
                if (!picker.timestamp) return;
                onChange(picker.timestamp);
                setOpen(false);
              }}
            >
              Set
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {value === null ? null : (
        <Button
          size="icon-sm"
          variant="ghost"
          shape="rounded"
          className="h-6 w-6"
          aria-label="Clear the schedule"
          onClick={() => onChange(null)}
        >
          <IconX size={12} />
        </Button>
      )}
    </span>
  );
}
