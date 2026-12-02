import { Suspense } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@vvedantb/ui";
import { IconCalendarEvent } from "@tabler/icons-react";
import dayjs from "@eva/shared/dates";
import {
  FIELD_ROW_CLASS,
  FIELD_TEXT_CLASS,
} from "@/lib/components/fields/FieldsSection";
import {
  LazyCalendar,
  preloadCalendar,
} from "@/lib/components/LazyCalendar";

function DateEnd({
  value,
  placeholder,
  format,
  onChange,
  disabled,
}: {
  value: number | undefined;
  placeholder: string;
  format: string;
  onChange: (epoch: number | null) => void;
  disabled: boolean;
}) {
  const selected = value ? new Date(value) : undefined;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          disabled={disabled}
          onPointerEnter={preloadCalendar}
          onFocus={preloadCalendar}
          className={`rounded px-0.5 transition-colors hover:text-foreground ${selected ? "" : "text-muted-foreground"}`}
        >
          {selected ? dayjs(selected).format(format) : placeholder}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Suspense fallback={null}>
          <LazyCalendar
            mode="single"
            selected={selected}
            onSelect={(date) => onChange(date ? date.getTime() : null)}
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Project start and end as one "start → end" row. Each end keeps its own
 * calendar popover, so either date can still be set or cleared on its own.
 * The year is written once when both ends share it, and a project with no end
 * date yet reads as "ongoing". `disabled` (an archived project) shows the
 * dates with no popovers.
 */
export function ProjectDateRangeField({
  start,
  end,
  onStartChange,
  onEndChange,
  disabled,
}: {
  start: number | undefined;
  end: number | undefined;
  onStartChange: (epoch: number | null) => void;
  onEndChange: (epoch: number | null) => void;
  disabled: boolean;
}) {
  const sharesYear =
    start !== undefined &&
    end !== undefined &&
    dayjs(start).year() === dayjs(end).year();

  return (
    <div className={`${FIELD_ROW_CLASS} gap-1 ${FIELD_TEXT_CLASS}`}>
      <IconCalendarEvent
        size={14}
        className="mr-0.5 shrink-0 text-muted-foreground"
      />
      <DateEnd
        value={start}
        placeholder="Start date"
        format={sharesYear ? "MMM D" : "MMM D, YYYY"}
        onChange={onStartChange}
        disabled={disabled}
      />
      <span className="text-muted-foreground">→</span>
      <DateEnd
        value={end}
        placeholder={start === undefined ? "End date" : "Ongoing"}
        format="MMM D, YYYY"
        onChange={onEndChange}
        disabled={disabled}
      />
    </div>
  );
}
