"use client";
import type { ReactNode } from "react";
import { messages } from "@/lib/messages/en";

const f = messages.submit;

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
    </div>
  );
}

type DetailsEditorProps = {
  type: string;
  subtype: string;
  details: Record<string, unknown>;
  onChange: (details: Record<string, unknown>) => void;
  sectionLabel: string;
  sectionHelp: string;
};

export function hasDetailsFields(type: string, subtype: string): boolean {
  if (type === "workshops" || type === "hackathons" || type === "career-fairs" || type === "webinars") {
    return true;
  }
  return Boolean(subtype && ["startup", "ctf", "datathon", "makeathon", "robotics"].includes(subtype));
}

export function DetailsEditor({
  type,
  subtype,
  details,
  onChange,
  sectionLabel,
  sectionHelp,
}: DetailsEditorProps) {
  if (!hasDetailsFields(type, subtype)) return null;

  function setField(key: string, value: unknown) {
    const next = { ...details };
    if (value === "" || value === undefined) {
      delete next[key];
    } else {
      next[key] = value;
    }
    onChange(next);
  }

  function boolSelect(id: string, key: string, label: string) {
    const val = details[key];
    const str = val === true ? "true" : val === false ? "false" : "";
    return (
      <Field id={id} label={label}>
        <select
          id={id}
          className="input"
          value={str}
          onChange={(e) => {
            const v = e.target.value;
            setField(key, v === "" ? undefined : v === "true");
          }}
        >
          <option value="">{f.detailAnyOption}</option>
          <option value="true">{f.detailYes}</option>
          <option value="false">{f.detailNo}</option>
        </select>
      </Field>
    );
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <legend className="text-sm font-semibold text-fg">{sectionLabel}</legend>
      <p className="text-xs text-fg-muted">{sectionHelp}</p>

      {type === "workshops" && (
        <>
          <Field id="detail-level" label={f.detailLevel}>
            <select
              id="detail-level"
              className="input"
              value={String(details.level ?? "")}
              onChange={(e) => setField("level", e.target.value)}
            >
              <option value="">{f.detailAnyOption}</option>
              {Object.entries(f.detailLevelOptions).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="detail-prereq" label={f.detailPrerequisites}>
            <input
              id="detail-prereq"
              className="input"
              maxLength={300}
              value={String(details.prerequisites ?? "")}
              onChange={(e) => setField("prerequisites", e.target.value)}
            />
          </Field>
          <Field id="detail-bring" label={f.detailWhatToBring}>
            <input
              id="detail-bring"
              className="input"
              maxLength={300}
              value={String(details.what_to_bring ?? "")}
              onChange={(e) => setField("what_to_bring", e.target.value)}
            />
          </Field>
        </>
      )}

      {type === "hackathons" && (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field id="detail-team-min" label={f.detailTeamSizeMin}>
              <input
                id="detail-team-min"
                type="number"
                min={1}
                max={50}
                className="input"
                value={details.team_size_min === undefined ? "" : String(details.team_size_min)}
                onChange={(e) =>
                  setField("team_size_min", e.target.value === "" ? undefined : Number(e.target.value))
                }
              />
            </Field>
            <Field id="detail-team-max" label={f.detailTeamSizeMax}>
              <input
                id="detail-team-max"
                type="number"
                min={1}
                max={50}
                className="input"
                value={details.team_size_max === undefined ? "" : String(details.team_size_max)}
                onChange={(e) =>
                  setField("team_size_max", e.target.value === "" ? undefined : Number(e.target.value))
                }
              />
            </Field>
          </div>
          <Field id="detail-eligibility" label={f.detailEligibility}>
            <input
              id="detail-eligibility"
              className="input"
              maxLength={300}
              value={String(details.eligibility ?? "")}
              onChange={(e) => setField("eligibility", e.target.value)}
            />
          </Field>
          <Field id="detail-deadline" label={f.detailSubmissionDeadline}>
            <input
              id="detail-deadline"
              type="datetime-local"
              className="input"
              value={String(details.submission_deadline ?? "")}
              onChange={(e) => setField("submission_deadline", e.target.value)}
            />
          </Field>

          {subtype === "startup" && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field id="detail-stage" label={f.detailStage}>
                <select
                  id="detail-stage"
                  className="input"
                  value={String(details.stage ?? "")}
                  onChange={(e) => setField("stage", e.target.value)}
                >
                  <option value="">{f.detailAnyOption}</option>
                  {Object.entries(f.detailStageOptions).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              {boolSelect("detail-investor", "investor_judging", f.detailInvestorJudging)}
            </div>
          )}

          {subtype === "ctf" && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field id="detail-ctf-format" label={f.detailCtfFormat}>
                <select
                  id="detail-ctf-format"
                  className="input"
                  value={String(details.ctf_format ?? "")}
                  onChange={(e) => setField("ctf_format", e.target.value)}
                >
                  <option value="">{f.detailAnyOption}</option>
                  {Object.entries(f.detailCtfFormatOptions).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="detail-platform-url" label={f.detailPlatformUrl}>
                <input
                  id="detail-platform-url"
                  type="url"
                  className="input"
                  maxLength={500}
                  value={String(details.platform_url ?? "")}
                  onChange={(e) => setField("platform_url", e.target.value)}
                />
              </Field>
            </div>
          )}

          {subtype === "datathon" && boolSelect("detail-dataset", "dataset_provided", f.detailDatasetProvided)}

          {(subtype === "makeathon" || subtype === "robotics") && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field id="detail-hardware" label={f.detailHardware}>
                <select
                  id="detail-hardware"
                  className="input"
                  value={String(details.hardware ?? "")}
                  onChange={(e) => setField("hardware", e.target.value)}
                >
                  <option value="">{f.detailAnyOption}</option>
                  {Object.entries(f.detailHardwareOptions).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="detail-rules-url" label={f.detailRulesUrl}>
                <input
                  id="detail-rules-url"
                  type="url"
                  className="input"
                  maxLength={500}
                  value={String(details.rules_url ?? "")}
                  onChange={(e) => setField("rules_url", e.target.value)}
                />
              </Field>
            </div>
          )}
        </>
      )}

      {type === "career-fairs" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field id="detail-audience" label={f.detailAudience}>
            <input
              id="detail-audience"
              className="input"
              maxLength={200}
              value={String(details.audience ?? "")}
              onChange={(e) => setField("audience", e.target.value)}
            />
          </Field>
          {boolSelect("detail-cv", "cv_required", f.detailCvRequired)}
        </div>
      )}

      {type === "webinars" && (
        <Field id="detail-platform" label={f.detailPlatform}>
          <input
            id="detail-platform"
            className="input"
            maxLength={60}
            value={String(details.platform ?? "")}
            onChange={(e) => setField("platform", e.target.value)}
          />
        </Field>
      )}
    </fieldset>
  );
}
