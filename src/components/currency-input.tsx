"use client";

import React, { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export const CurrencyInput: React.FC<CurrencyInputProps> = ({ value, onChange, disabled }) => {
  const [displayValue, setDisplayValue] = useState(String(value || ''));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    // This effect ensures that if the value is changed externally (e.g., by form.reset),
    // the display value updates accordingly, but only when not focused to avoid disrupting user input.
    if (!isFocused) {
      setDisplayValue(
        new Intl.NumberFormat('es-AR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(value || 0)
      );
    }
  }, [value, isFocused]);

  const handleFocus = () => {
    setIsFocused(true);
    // When focusing, show the raw number for easier editing.
    setDisplayValue(String(value || '').replace('.', ','));
  };

  const handleBlur = () => {
    setIsFocused(false);
    // On blur, format the value to currency string for display.
    setDisplayValue(
      new Intl.NumberFormat('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value || 0)
    );
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    
    // Allow only numbers, a comma, or a period.
    if (/^-?[\d,.]*$/.test(rawValue)) {
      setDisplayValue(rawValue); // Update display to show what user is typing.
      
      const normalizedValue = rawValue.replace(',', '.');
      const numericValue = parseFloat(normalizedValue);

      if (!isNaN(numericValue)) {
        onChange(numericValue); // Propagate valid number change to the parent form.
      } else if (rawValue === '' || rawValue === '-' || rawValue === ',' || rawValue === '.') {
        onChange(0); // Treat incomplete inputs as 0.
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation(); // Stop the event from bubbling up to the form
      e.currentTarget.blur();
    }
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={displayValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      className="text-right"
    />
  );
};
