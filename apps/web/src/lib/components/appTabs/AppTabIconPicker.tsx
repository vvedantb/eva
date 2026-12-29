import { useState } from "react";
import {
  Button,
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@vvedantb/ui";
import {
  APP_TAB_ICON_LABELS,
  APP_TAB_ICON_NAMES,
  appTabIconName,
  type AppTabIconName,
} from "@eva/shared/appTabIcons";
import { appTabIcon } from "./appTabIcons";

interface AppTabIconPickerProps {
  value: string;
  onChange: (icon: AppTabIconName) => void;
  disabled?: boolean;
  className?: string;
}

export function AppTabIconPicker({
  value,
  onChange,
  disabled,
  className,
}: AppTabIconPickerProps) {
  const [open, setOpen] = useState(false);
  const selected = appTabIconName(value);
  const { Icon } = appTabIcon(selected);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="secondary"
          disabled={disabled}
          className={cn("shrink-0", className)}
          aria-label={`Icon: ${APP_TAB_ICON_LABELS[selected]}`}
        >
          <Icon className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="grid grid-cols-6 gap-1">
          {APP_TAB_ICON_NAMES.map((name) => {
            const { Icon: Outline, ActiveIcon } = appTabIcon(name);
            const isSelected = name === selected;
            const Choice = isSelected ? ActiveIcon : Outline;
            return (
              <Button
                key={name}
                size="icon"
                variant="ghost"
                className={cn(
                  "size-10 sm:size-9",
                  isSelected && "bg-accent-soft text-accent-soft-foreground",
                )}
                aria-label={APP_TAB_ICON_LABELS[name]}
                aria-pressed={isSelected}
                title={APP_TAB_ICON_LABELS[name]}
                onClick={() => {
                  setOpen(false);
                  if (!isSelected) onChange(name);
                }}
              >
                <Choice className="h-5 w-5" />
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
