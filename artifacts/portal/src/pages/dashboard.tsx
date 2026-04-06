import { useHealthCheck, useListModels } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Activity, CheckCircle2, XCircle, Database, Server } from "lucide-react";
import { SiOpenai, SiAnthropic } from "react-icons/si";

export default function Dashboard() {
  const { data: health, isLoading: healthLoading, isError: healthError } = useHealthCheck();
  const { data: modelsData, isLoading: modelsLoading, isError: modelsError } = useListModels();

  const isHealthy = health?.status === "ok";

  const openaiModels = modelsData?.data?.filter((m) => m.owned_by === "openai" || m.id.includes("gpt") || m.id.includes("o3") || m.id.includes("o4")) || [];
  const anthropicModels = modelsData?.data?.filter((m) => m.owned_by === "anthropic" || m.id.includes("claude")) || [];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">System Status</h1>
        <p className="text-muted-foreground">Monitor your AI proxy health and available models.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Proxy Status</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {healthLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : healthError ? (
              <div className="flex items-center space-x-2 text-destructive">
                <XCircle className="h-5 w-5" />
                <span className="text-2xl font-bold">Offline</span>
              </div>
            ) : (
              <div className="flex items-center space-x-2 text-primary">
                <CheckCircle2 className="h-5 w-5" />
                <span className="text-2xl font-bold">Healthy</span>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Models</CardTitle>
            <Database className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {modelsLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : modelsError ? (
              <span className="text-2xl font-bold text-muted-foreground">--</span>
            ) : (
              <div className="text-2xl font-bold">{modelsData?.data?.length || 0}</div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col space-y-4">
        <h2 className="text-2xl font-bold tracking-tight">Available Models</h2>
        
        <div className="grid gap-6 md:grid-cols-2">
          {/* OpenAI Models */}
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <div className="flex items-center space-x-2">
                <SiOpenai className="h-5 w-5" />
                <CardTitle>OpenAI</CardTitle>
              </div>
              <CardDescription>Models compatible with the Chat Completions API</CardDescription>
            </CardHeader>
            <CardContent>
              {modelsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : modelsError ? (
                <div className="text-sm text-muted-foreground py-4 text-center">
                  Failed to load models. Ensure your API key is configured.
                </div>
              ) : openaiModels.length === 0 ? (
                <div className="text-sm text-muted-foreground py-4 text-center">
                  No OpenAI models found.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {openaiModels.map((model) => (
                    <div key={model.id} className="flex items-center justify-between p-3 border rounded-md bg-card">
                      <div className="flex items-center space-x-3">
                        <Server className="h-4 w-4 text-muted-foreground" />
                        <span className="font-mono text-sm font-medium">{model.id}</span>
                      </div>
                      <Badge variant="secondary" className="font-mono text-xs">Ready</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Anthropic Models */}
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <div className="flex items-center space-x-2">
                <SiAnthropic className="h-5 w-5" />
                <CardTitle>Anthropic</CardTitle>
              </div>
              <CardDescription>Models compatible with the Messages API</CardDescription>
            </CardHeader>
            <CardContent>
              {modelsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : modelsError ? (
                <div className="text-sm text-muted-foreground py-4 text-center">
                  Failed to load models. Ensure your API key is configured.
                </div>
              ) : anthropicModels.length === 0 ? (
                <div className="text-sm text-muted-foreground py-4 text-center">
                  No Anthropic models found.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {anthropicModels.map((model) => (
                    <div key={model.id} className="flex items-center justify-between p-3 border rounded-md bg-card">
                      <div className="flex items-center space-x-3">
                        <Server className="h-4 w-4 text-muted-foreground" />
                        <span className="font-mono text-sm font-medium">{model.id}</span>
                      </div>
                      <Badge variant="secondary" className="font-mono text-xs">Ready</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
