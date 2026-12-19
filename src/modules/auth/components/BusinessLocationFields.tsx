import { useState } from "react";
import { colombianDepartments } from "@/shared/constants/colombia-locations";
import styles from "./RegistrationWizard.module.css";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";

const departments = [...colombianDepartments].sort((a, b) =>
  a.name.localeCompare(b.name, "es-CO"),
);

function locationLabel(city: string, department: string) {
  return city === department ? city : `${city}, ${department}`;
}

export function BusinessLocationFields({
  value,
  onChange,
  error,
  language = "es",
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  language?: string;
}) {
  const english = language === "en";
  const [departmentCode, setDepartmentCode] = useState(
    () =>
      departments.find((department) =>
        department.municipalities.some(
          (municipality) =>
            locationLabel(municipality.name, department.name) === value,
        ),
      )?.code ?? "",
  );
  const department = departments.find((item) => item.code === departmentCode);
  const municipalities = [...(department?.municipalities ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, "es-CO"),
  );
  const selectedMunicipality = municipalities.find(
    (municipality) =>
      locationLabel(municipality.name, department?.name ?? "") === value,
  );

  return (
    <>
      <div className={styles.field}>
        <span className={styles.label}>
          {english ? "Department" : "Departamento"}
        </span>
        <SearchableSelect
          className={styles.input}
          required
          aria-label={english ? "Department" : "Departamento"}
          searchPlaceholder={
            english ? "Search departments..." : "Buscar departamento..."
          }
          value={departmentCode}
          aria-invalid={Boolean(error && !department)}
          onChange={(event) => {
            setDepartmentCode(event.target.value);
            onChange("");
          }}
        >
          <option value="" disabled>
            {english ? "Select a department" : "Selecciona un departamento"}
          </option>
          {departments.map((item) => (
            <option value={item.code} key={item.code}>
              {item.name}
            </option>
          ))}
        </SearchableSelect>
      </div>
      <div className={styles.field}>
        <span className={styles.label}>
          {english ? "Municipality" : "Municipio"}
        </span>
        <SearchableSelect
          className={styles.input}
          required
          aria-label={english ? "Municipality" : "Municipio"}
          searchPlaceholder={
            english ? "Search municipalities..." : "Buscar municipio..."
          }
          disabled={!department}
          value={selectedMunicipality?.code ?? ""}
          aria-invalid={Boolean(error && department)}
          onChange={(event) => {
            const municipality = municipalities.find(
              (item) => item.code === event.target.value,
            );
            onChange(
              department && municipality
                ? locationLabel(municipality.name, department.name)
                : "",
            );
          }}
        >
          <option value="" disabled>
            {department
              ? english
                ? "Select a municipality"
                : "Selecciona un municipio"
              : english
                ? "Select the department first"
                : "Primero selecciona el departamento"}
          </option>
          {municipalities.map((item) => (
            <option value={item.code} key={item.code}>
              {item.name}
            </option>
          ))}
        </SearchableSelect>
        {error ? (
          <span role="alert" className={styles.errorMessage}>
            {error}
          </span>
        ) : null}
      </div>
    </>
  );
}
