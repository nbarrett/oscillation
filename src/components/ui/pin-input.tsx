import { cn } from "@/lib/cn"
import { Input, type InputProps } from "./input"

interface PinInputProps extends Omit<InputProps, "onChange" | "type"> {
  invalid?: boolean
  onPinChange?: (pin: string) => void
}

export function PinInput({ invalid = false, onPinChange, className, ...props }: PinInputProps) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      maxLength={4}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      data-form-type="other"
      aria-invalid={invalid}
      onChange={event => {
        const pin = event.target.value.replace(/\D/g, "")
        if (pin !== event.target.value) event.target.value = pin
        onPinChange?.(pin)
      }}
      className={cn("[-webkit-text-security:disc]", invalid && "border-destructive focus-visible:ring-destructive", className)}
    />
  )
}
