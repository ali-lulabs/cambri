/** "+2 more" after the first product's name when a ticket holds several products. */
export function MoreProducts({ count }: { count: number }) {
  if (!(count > 1)) return null;
  return (
    <span className="ml-1.5 whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
      +{count - 1} more
    </span>
  );
}
