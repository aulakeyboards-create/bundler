import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TradingPage() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Trading</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Trading UI placeholder.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}


