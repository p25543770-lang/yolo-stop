import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export interface DropdownOption {
  value: string
  label: string
  description?: string
  disabled?: boolean
}

interface DropdownProps {
  value: string
  options: DropdownOption[]
  onChange: (value: string) => void
  ariaLabel: string
  id?: string
  className?: string
  prefixLabel?: string
  leadingIcon?: ReactNode
  placeholder?: string
  disabled?: boolean
}

export default function Dropdown({
  value,
  options,
  onChange,
  ariaLabel,
  id: triggerId,
  className = '',
  prefixLabel,
  leadingIcon,
  placeholder = 'Выберите…',
  disabled = false,
}: DropdownProps) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const typeaheadRef = useRef('')
  const typeaheadTimerRef = useRef<number | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const selectedIndex = options.findIndex((option) => option.value === value)
  const [activeIndex, setActiveIndex] = useState(Math.max(selectedIndex, 0))
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined
  const listId = `dropdown-list-${id}`
  const optionId = (index: number) => `dropdown-option-${id}-${index}`

  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setIsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [isOpen])

  useEffect(() => () => {
    if (typeaheadTimerRef.current !== null) window.clearTimeout(typeaheadTimerRef.current)
  }, [])

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return
    document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, activeIndex])

  const findEnabledIndex = (startIndex: number, direction: 1 | -1) => {
    if (!options.length) return -1
    for (let offset = 0; offset < options.length; offset += 1) {
      const index = (startIndex + offset * direction + options.length * 2) % options.length
      if (!options[index].disabled) return index
    }
    return -1
  }

  const openMenu = (initialIndex = selectedIndex) => {
    const nextIndex = initialIndex >= 0 && !options[initialIndex]?.disabled
      ? initialIndex
      : findEnabledIndex(initialIndex >= 0 ? initialIndex : 0, 1)
    setActiveIndex(nextIndex)
    setIsOpen(true)
  }

  const selectOption = (option: DropdownOption) => {
    if (option.disabled) return
    onChange(option.value)
    setIsOpen(false)
  }

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) {
        openMenu(selectedIndex)
        return
      }
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((current) => findEnabledIndex(current + direction, direction))
      return
    }
    if (event.key === 'Home' || event.key === 'End') {
      if (!options.length) return
      event.preventDefault()
      const indexes = options.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0)
      if (indexes.length) {
        if (!isOpen) setIsOpen(true)
        setActiveIndex(event.key === 'Home' ? indexes[0] : indexes[indexes.length - 1])
      }
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!isOpen) openMenu(selectedIndex)
      else if (options[activeIndex]) selectOption(options[activeIndex])
      return
    }
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      setIsOpen(false)
      return
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      typeaheadRef.current = `${typeaheadRef.current}${event.key.toLocaleLowerCase()}`
      if (typeaheadTimerRef.current !== null) window.clearTimeout(typeaheadTimerRef.current)
      typeaheadTimerRef.current = window.setTimeout(() => { typeaheadRef.current = '' }, 650)
      const query = typeaheadRef.current
      const matchIndex = options.findIndex((option) => !option.disabled && option.label.toLocaleLowerCase().startsWith(query))
      if (matchIndex >= 0) {
        if (!isOpen) setIsOpen(true)
        setActiveIndex(matchIndex)
      }
    }
  }

  const optionStart = options.findIndex((option) => !option.disabled)

  return (
    <div ref={rootRef} className={`select-wrap dropdown-select ${className} ${isOpen ? 'is-open' : ''}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className="dropdown-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-activedescendant={isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        disabled={disabled}
        onClick={() => isOpen ? setIsOpen(false) : openMenu(optionStart >= 0 && selectedIndex < 0 ? optionStart : selectedIndex)}
        onKeyDown={onTriggerKeyDown}
        onBlur={(event) => {
          if (!rootRef.current?.contains(event.relatedTarget as Node | null)) setIsOpen(false)
        }}
      >
        {leadingIcon && <span className="dropdown-leading-icon" aria-hidden="true">{leadingIcon}</span>}
        {prefixLabel && <span className="dropdown-prefix-label" aria-hidden="true">{prefixLabel}</span>}
        <span className="dropdown-value">{selectedOption?.label ?? placeholder}</span>
        <span className={`dropdown-chevron ${isOpen ? 'is-open' : ''}`} aria-hidden="true"><ChevronDown size={14} /></span>
      </button>
      {isOpen && (
        <div id={listId} className="dropdown-menu" role="listbox" aria-label={ariaLabel}>
          {options.map((option, index) => (
            <div
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              className={`dropdown-option ${index === activeIndex ? 'is-active' : ''} ${option.value === value ? 'is-selected' : ''} ${option.disabled ? 'is-disabled' : ''}`}
              onMouseEnter={() => !option.disabled && setActiveIndex(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectOption(option)}
            >
              <span className="dropdown-option-copy">
                <span className="dropdown-option-title">{option.label}</span>
                {option.description && <span className="dropdown-option-description">{option.description}</span>}
              </span>
              {option.value === value && <Check className="dropdown-option-check" size={15} aria-hidden="true" />}
            </div>
          ))}
          {!options.length && <span className="dropdown-empty">Нет доступных вариантов</span>}
        </div>
      )}
    </div>
  )
}
