import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function DeployPage() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Deploy</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Deployment UI placeholder.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}


