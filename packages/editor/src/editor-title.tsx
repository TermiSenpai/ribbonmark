import type { Ref } from "react";
import styles from "./editor.module.css";

/** The title of the chapter, above its text and with the look it has when it is read. */
export function EditorTitle({
  ref,
  label,
  placeholder,
  language,
  value,
  onChange,
  onEnter,
}: {
  ref?: Ref<HTMLTextAreaElement>;
  label: string;
  placeholder: string;
  language: string;
  value: string;
  onChange: (value: string) => void;
  /** Goes on to the text. */
  onEnter: () => void;
}) {
  return (
    // The copy grows with the text where the field cannot do it by itself.
    <div className={styles.title} data-copy={value || placeholder}>
      <textarea
        ref={ref}
        rows={1}
        maxLength={300}
        aria-label={label}
        placeholder={placeholder}
        lang={language}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, " "))}
        onKeyDown={(event) => {
          // While a word is being composed, Enter accepts it.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          const { selectionStart, selectionEnd, value: text } = event.currentTarget;
          const isAtEnd = selectionStart === text.length && selectionEnd === text.length;
          if (event.key !== "Enter" && !(event.key === "ArrowDown" && isAtEnd)) return;
          event.preventDefault();
          onEnter();
        }}
      />
    </div>
  );
}
