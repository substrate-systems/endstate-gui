/** Names, each with what there is to say of it. */
export const NewsList = ({ list }: { list: ReadonlyArray<{ name: string; says: readonly string[] }> }) => (
  <ul className="space-y-2 text-[13.5px]">
    {list.map(({ name, says }, index) => (
      <li key={index} className="[overflow-wrap:anywhere]">
        {name}
        {says.map((line, at) => <span key={at} className="block text-[13px] text-muted-foreground">{line}</span>)}
      </li>
    ))}
  </ul>
);
