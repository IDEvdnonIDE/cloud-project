# Load balancing & autoscaling demo (video script)

This is the script for the Task 1 demonstration (10 marks: *"demonstrate the effect in
practice"*). Plan for roughly 5-7 minutes. It assumes the app is already deployed with
[`deploy/README.md`](deploy/README.md) steps 0-7. If GKE fails on the day, use the
[local backup demo](#backup-the-same-demo-locally-with-docker-compose) at the end.

## Before you hit record

1. Install the `hey` load generator:

   ```bash
   brew install hey
   ```

   On Linux/Windows with Go installed: `go install github.com/rakyll/hey@latest`.
   No `hey` at all? Scene 3 has an in-cluster fallback.

2. Open **three terminal windows side by side** at a readable font size, and run this in each:

   ```bash
   export API_IP=$(kubectl get svc api -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export WEB_IP=$(kubectl get svc frontend -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   ```

3. Check the HPA is reading metrics (it shows a percentage, not `<unknown>`): `kubectl get hpa`.
4. Open `http://$WEB_IP` in a browser tab.

> `/api/v1/stress` is a **demo-only** endpoint (`server/healthRoutes.js`). It busy-loops for
> `ms` milliseconds (max 2000) to create CPU load. It only works because the Deployment sets
> `ENABLE_STRESS_ENDPOINT=true`.

---

## Scene 1: Architecture and what's running (≈45 s)

**Say:** "Spoonful runs on GKE Autopilot in europe-west2. The React frontend and the Express API
each run as a Deployment of identical pods. A Kubernetes Service of type LoadBalancer gives each one a
Google Cloud load balancer with a public IP, and a HorizontalPodAutoscaler scales the API between
2 and 6 pods based on CPU."

```bash
kubectl get deploy,pods -o wide
kubectl get svc
kubectl get hpa
```

**Point out:** 3 `api-…` pods (on different nodes where possible), the `EXTERNAL-IP` of the `api`
and `frontend` Services, and the HPA with `TARGETS cpu: 1%/50%`, `MINPODS 2`, `MAXPODS 6`.

Show the website in the browser.

## Scene 2: Load balancing across pods (≈45 s)

**Say:** "Every API response includes the hostname of the pod that served it. If I call the same
public IP repeatedly, the load balancer spreads the requests across the pods."

```bash
for i in $(seq 1 12); do curl -s http://$API_IP/api/v1/whoami; echo; done
```

**Point out:** the `hostname` changes between the pod names shown by `kubectl get pods`.
A summary that's easier to read on video:

```bash
for i in $(seq 1 30); do curl -s http://$API_IP/api/v1/whoami; echo; done | sort | uniq -c
```

(Optional) The same through the website's own nginx: `curl -s http://$WEB_IP/api/v1/whoami`.

## Scene 3: Autoscaling up under load, then back down (≈2.5 min)

**Terminal 1** (watch the autoscaler):

```bash
kubectl get hpa api -w
```

**Terminal 2** (watch pods appear and disappear):

```bash
kubectl get pods -l app=spoonful-api -w
```

**Terminal 3** (3 minutes of load: 40 concurrent clients, each request burns 200 ms of CPU):

```bash
hey -z 3m -c 40 "http://$API_IP/api/v1/stress?ms=200"
```

<details><summary>No <code>hey</code>? Generate the load from inside the cluster instead</summary>

```bash
kubectl run loadgen --rm -it --restart=Never --image=busybox:1.36 -- /bin/sh -c \
  'for i in $(seq 1 20); do (while true; do wget -qO- "http://api/api/v1/stress?ms=200" >/dev/null; done) & done; wait'
```

Stop it with Ctrl+C. The pod is removed automatically.
</details>

**Say while it runs:** "The HPA target is 50 % of each pod's CPU request (100 millicores). The load
pushes CPU well over the target, so the HPA computes `ceil(current × actual / target)` and adds pods.
Autopilot adds nodes if needed. New pods only get traffic once their readiness probe on `/health` passes."

**Point out (scaling up):**
1. Terminal 1: `TARGETS` jumps well past 50 % (e.g. `cpu: 240%/50%`), then `REPLICAS` climbs 3 → 5 → 6.
2. Terminal 2: new `api-…` pods go `Pending` → `ContainerCreating` → `Running` (`1/1` ready).
   On Autopilot a new node can take 1-2 minutes. That's fine, keep talking.
3. Re-run the whoami loop from scene 2: up to 6 different hostnames now.
4. When `hey` finishes, show its summary: requests/sec, latency distribution, and no errors
   in `Status code distribution` (all `[200]`).

**Point out (scaling down):** keep terminals 1 and 2 running. About 1-2 minutes after the load
stops, CPU drops to ~1 % and `REPLICAS` steps down 6 → 5 → … → 2 (one pod every 15 s after a 60 s
stabilisation window, set in `k8s/api-hpa.yaml`). Terminal 2 shows pods `Terminating`.

**Say:** "When demand drops, the HPA removes pods again so we don't pay for idle capacity, but
it never goes below 2, so there's always a spare replica."

## Scene 4: Self-healing, a pod is killed and the service stays up (≈1 min)

**Terminal 1** (continuous traffic, one status code per request):

```bash
while true; do curl -s -o /dev/null -w "%{http_code} " --max-time 2 http://$API_IP/api/v1/whoami; sleep 0.2; done
```

**Terminal 2**:

```bash
kubectl get pods -l app=spoonful-api -w
```

**Terminal 3** (delete one pod: this picks the first one listed):

```bash
kubectl delete pod $(kubectl get pods -l app=spoonful-api -o jsonpath='{.items[0].metadata.name}')
```

**Say:** "I've just deleted a pod. The Service stops sending traffic to it, the other pods keep
answering, and the Deployment controller immediately creates a replacement to get back to the
desired count."

**Point out:** terminal 1 keeps printing `200`, terminal 2 shows the old pod `Terminating` and a new
one `ContainerCreating` → `Running`.

## Scene 5 (optional): latency with 1 vs 3 replicas (≈1.5 min)

Pin the HPA so it can't interfere, then run the same benchmark twice.

```bash
kubectl patch hpa api -p '{"spec":{"minReplicas":1,"maxReplicas":1}}'
kubectl get pods -l app=spoonful-api          # wait until only 1 is Running
hey -n 400 -c 20 "http://$API_IP/api/v1/stress?ms=100"
```

```bash
kubectl patch hpa api -p '{"spec":{"minReplicas":3,"maxReplicas":3}}'
kubectl get pods -l app=spoonful-api          # wait until 3 are Running and 1/1 ready
hey -n 400 -c 20 "http://$API_IP/api/v1/stress?ms=100"
```

Restore autoscaling afterwards:

```bash
kubectl patch hpa api -p '{"spec":{"minReplicas":2,"maxReplicas":6}}'
```

**Point out:** compare `Requests/sec` and the `Latency distribution` (50 % and 95 % lines) between the
runs. One pod is capped at 250 millicores, so requests queue. With three, throughput is roughly ×3
and p95 latency drops sharply. Put the two numbers side by side on screen or on a slide.

## Scene 6 (optional): HTTPS

If you did deploy/README.md step 8, open `https://<your sslip.io host>` and click the padlock, or run
`curl -vk https://<ingress-ip>/api/v1/whoami 2>&1 | grep -E "SSL connection|subject"`.

## Wrap-up line

"So the app is containerised with Docker, deployed on GKE, load-balanced by Kubernetes Services
and Google Cloud load balancers, scales automatically with the HPA, and survives pod failures
with no downtime."

**Then delete the cluster** (deploy/README.md step 9).

---

## Backup: the same demo locally with Docker Compose

Use this if GKE is unavailable. It shows load balancing, scaling and failover on your laptop
(no autoscaler: you scale by hand). Needs Docker Desktop running and `.env` in the repo root.

```bash
docker compose up -d --build --scale api=3
docker compose ps
```

**Load balancing:** `lb` (nginx) round-robins across the 3 `api` containers. Each answers in turn:

```bash
for i in $(seq 1 9); do curl -s http://localhost/api/v1/whoami; echo; done
for i in $(seq 1 30); do curl -s http://localhost/api/v1/whoami; echo; done | sort | uniq -c   # 10 / 10 / 10
```

**Scaling out with no downtime or nginx restart** (nginx re-reads Docker's DNS every 5 s):

```bash
docker compose up -d --scale api=5 --no-recreate
sleep 6
for i in $(seq 1 50); do curl -s http://localhost/api/v1/whoami; echo; done | sort | uniq -c   # 10 x 5
```

**Failover:** kill a replica while traffic is flowing. Every request still returns 200:

```bash
docker stop $(docker compose ps -q api | head -1)
for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code} " http://localhost/api/v1/whoami; done; echo
```

**Load test** (`hey -z 30s -c 20 "http://localhost/api/v1/stress?ms=200"`) with
`docker stats` open in another terminal shows the CPU spread across all replicas.

Clean up:

```bash
docker compose down
```
