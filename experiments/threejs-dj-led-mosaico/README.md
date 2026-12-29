# Palco LED — mosaico anamórfico

Simulador em tempo real de uma proposta de luz e cenografia para uma festa de música eletrônica. Uma câmera virtual filma o DJ; essa imagem alimenta um arco de painéis LED quadrados. A estrutura começa atrás do DJ, sobe e passa por cima da pista. O desenho só “fecha” quando alguém olha do ponto de vista escolhido.

O padrão é o DJ 3D animado. A webcam é um interruptor na interface.

## Como abrir

Módulos ES não abrem em `file://`. Na raiz do repositório:

```bash
npx serve .
```

Abra `/experiments/threejs-dj-led-mosaico/`. No lab, a página fica em `/threejs-dj-led-mosaico/`.

## Espaço proposto

Sala média, sem monumentalidade:

| Medida | Padrão |
|---|---|
| Sala | 14 m × 18 m × 7,4 m |
| Painel | 0,5 m × 0,5 m (também 1 m × 1 m) |
| Folga | 3 cm |
| Largura do arco | 8 m |
| Raio / altura da curva | 5,2 m |
| Arco | 132° |
| Comprimento do arco | ≈ 12,0 m |

A câmera de fechamento fica na pista, sob o arco, olhando a face interna dos painéis. Desse ponto o mosaico se alinha; de qualquer outro, a imagem se parte.

## Controles

- **Fonte da imagem:** câmera virtual (padrão) ou webcam.
- **Mapeamento:** mosaico / anamórfico, frontal, multiângulo.
- **Pontos de vista:** frente do DJ, ponto de fechamento, meio da pista, fundo, topo, lateral. A troca mistura uma câmera na outra.
- **Navegação:** órbita, ou voo com mouse + WASD, Q/E e Shift.
- **Estrutura:** tamanho do painel, folga, largura, raio e arco.

## Créditos

O DJ é o modelo Michelle, personagem Mixamo / Adobe, distribuído nos exemplos do Three.js (`Michelle.glb`, clipe `SambaDance`). Uso conforme os termos Mixamo: projetos pessoais, comerciais e sem fins lucrativos. Three.js é MIT. lil-gui é MIT.

## Backlog

Ainda fora desta versão, de propósito:

- névoa / haze
- iluminação volumétrica
- silhuetas do público
- reflexos de luz no piso
