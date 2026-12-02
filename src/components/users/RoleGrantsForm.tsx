import { RoleForm } from "@/components/users/RoleForm";

interface RoleGrantsFormProps {
  onRoleAdded: () => void;
}

/**
 * Shares the exact React Hook Form-controlled AccessSelector and validation schema
 * with RoleForm so every role-creation entry point emits catalog-validated
 * `module.feature.action` grants consistently.
 */
export function RoleGrantsForm({ onRoleAdded }: RoleGrantsFormProps) {
  return <RoleForm onRoleAdded={onRoleAdded} />;
}
