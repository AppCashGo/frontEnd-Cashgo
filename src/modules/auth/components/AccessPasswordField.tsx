import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import styles from "./LoginForm.module.css";

export function AccessPasswordField({ label, showLabel, hideLabel, value, disabled, minLength, onChange }: {
  label: string;
  showLabel: string;
  hideLabel: string;
  value: string;
  disabled: boolean;
  minLength?: number;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>{label}</label>
      <div className={styles.passwordField}>
        <input
          autoComplete="new-password"
          className={styles.input}
          disabled={disabled}
          id={id}
          maxLength={72}
          minLength={minLength}
          required
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          aria-controls={id}
          aria-label={visible ? hideLabel : showLabel}
          disabled={disabled}
          type="button"
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
