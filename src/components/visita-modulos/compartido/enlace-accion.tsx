import type { MouseEvent, ReactNode } from "react";

/**
 * Acción de consulta con aspecto de botón pero implementada como enlace.
 *
 * En modo lectura los módulos de pruebas van dentro de un `fieldset disabled`
 * (`SoloTecnicoAsignado`), que deshabilita todos los botones que contiene. Los
 * enlaces no se deshabilitan, así que "Volver al workspace" o "Ver manual"
 * siguen funcionando. `href` da un destino real (abrir en otra pestaña) y
 * `onClick` decide la navegación (p. ej. `irAModulo`, sin el router de Next).
 */
export function EnlaceAccion({
  href = "#",
  onClick,
  className,
  title,
  children,
}: {
  href?: string;
  onClick: () => void;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    onClick();
  }
  return (
    <a href={href} role="button" title={title} onClick={handleClick} className={className}>
      {children}
    </a>
  );
}
