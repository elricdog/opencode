import { type ComponentProps } from "solid-js"

export const Mark = (props: { class?: string }) => {
  return (
    <svg
      data-component="logo-mark"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 16 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path data-slot="logo-logo-mark-shadow" d="M12 16H4V8H12V16Z" fill="var(--icon-weak-base)" />
      <path data-slot="logo-logo-mark-o" d="M12 4H4V16H12V4ZM16 20H0V0H16V20Z" fill="var(--icon-strong-base)" />
    </svg>
  )
}

export const Splash = (props: Pick<ComponentProps<"svg">, "ref" | "class">) => {
  return (
    <svg
      ref={props.ref}
      data-component="logo-splash"
      classList={{ [props.class ?? ""]: !!props.class }}
      viewBox="0 0 80 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M60 80H20V40H60V80Z" fill="var(--icon-base)" />
      <path d="M60 20H20V80H60V20ZM80 100H0V0H80V100Z" fill="var(--icon-strong-base)" />
    </svg>
  )
}

export const Logo = (props: { class?: string }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 324 42"
      fill="none"
      classList={{ [props.class ?? ""]: !!props.class }}
    >
      <g>
        <path d="M0 6H24V12H0ZM0 12H6V18H0ZM0 18H24V24H0ZM18 24H24V30H18ZM0 30H24V36H0Z" fill="var(--icon-base)" />
        <path d="M30 6H54V12H30ZM30 12H36V36H30ZM39 12H45V24H39ZM48 12H54V36H48Z" fill="var(--icon-base)" />
        <path d="M69 6H75V36H69Z" fill="var(--icon-base)" />
        <path d="M108 30H96V18H108V30Z" fill="var(--icon-weak-base)" />
        <path d="M108 12H96V30H108V12ZM114 36H90V6H114V36Z" fill="var(--icon-base)" />
        <path d="M138 30H126V18H138V30Z" fill="var(--icon-weak-base)" />
        <path d="M126 30H138V12H126V30ZM144 36H126V42H120V6H144V36Z" fill="var(--icon-base)" />
        <path d="M174 24V30H156V24H174Z" fill="var(--icon-weak-base)" />
        <path d="M174 24H156V30H174V36H150V6H174V24ZM156 18H168V12H156V18Z" fill="var(--icon-base)" />
        <path d="M198 36H186V18H198V36Z" fill="var(--icon-weak-base)" />
        <path d="M198 12H186V36H180V6H198V12ZM204 36H198V12H204V36Z" fill="var(--icon-base)" />
        <path d="M234 30H216V18H234V30Z" fill="var(--icon-weak-base)" />
        <path d="M234 12H216V30H234V36H210V6H234V12Z" fill="var(--icon-strong-base)" />
        <path d="M258 30H246V18H258V30Z" fill="var(--icon-weak-base)" />
        <path d="M258 12H246V30H258V12ZM264 36H240V6H264V36Z" fill="var(--icon-strong-base)" />
        <path d="M288 30H276V18H288V30Z" fill="var(--icon-weak-base)" />
        <path d="M288 12H276V30H288V12ZM294 36H270V6H288V0H294V36Z" fill="var(--icon-strong-base)" />
        <path d="M324 24V30H306V24H324Z" fill="var(--icon-weak-base)" />
        <path d="M306 12V18H318V12H306ZM324 24H306V30H324V36H300V6H324V24Z" fill="var(--icon-strong-base)" />
      </g>
    </svg>
  )
}
