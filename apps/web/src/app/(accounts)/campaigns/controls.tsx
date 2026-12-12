import { ActionForm } from "../forms";
import { change } from "@/server/licensing/actions";

export function Command({
  op,
  id,
  submit,
  children,
  file,
  hash,
}: {
  op: string;
  id: string;
  submit: string;
  children?: React.ReactNode;
  file?: string;
  hash?: string;
}) {
  return (
    <ActionForm action={change} submit={submit}>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="file" value={file ?? ""} />
      <input type="hidden" name="hash" value={hash ?? ""} />
      {children}
    </ActionForm>
  );
}
export function Agree({ children }: { children: React.ReactNode }) {
  return (
    <label className="check">
      <input name="agree" type="checkbox" required />
      {children}
    </label>
  );
}
export function Options({ name, label, values }: { name: string; label: string; values: readonly string[] }) {
  return (
    <label>
      {label}
      <select aria-label={label} name={name} required>
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
}
