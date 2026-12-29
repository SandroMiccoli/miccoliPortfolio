# Palco LED — mosaico anamórfico

Simulador em tempo real de uma proposta de luz e cenografia para uma festa pequena. Uma câmera virtual filma o DJ; essa imagem alimenta painéis LED quadrados, soltos e com folga entre si. O desenho só “fecha” quando alguém olha do ponto de vista escolhido.

O padrão é o DJ 3D animado. A webcam é um interruptor na interface.

## Como abrir

Módulos ES não abrem em `file://`. Na raiz do repositório:

```bash
npx serve .
```

Abra `/experiments/threejs-dj-led-mosaico/`. No lab, a página fica em `/threejs-dj-led-mosaico/`.

## Espaço proposto

| Medida | Padrão |
|---|---|
| Sala | 9,2 m × 11,4 m × 4,8 m |
| Painel | 0,5 m × 0,5 m (também 1 m × 1 m) |
| Folga mínima sobre a pista | 2,55 m |
| Layout inicial | Croqui |

## Layouts

- **Croqui:** o desenho de referência. Um U de painéis em volta do DJ e da pista, mais painéis soltos sobre o público.
- **Nuvem:** três grupos soltos — atrás do DJ, à esquerda e à direita da pista.
- **Fita:** uma faixa em S que sai de trás do DJ e serpenteia sobre a pista.
- **Curva:** o arco contínuo anterior, em escala menor.

Semente e caos mudam o deslocamento dos layouts soltos. O resultado é determinístico: a mesma semente devolve o mesmo arranjo.

A câmera de fechamento fica na pista, olhando o conjunto de painéis. Desse ponto o mosaico se alinha, com buracos onde há vão entre os painéis.

## Controles

- **Fonte da imagem:** câmera virtual (padrão) ou webcam.
- **Mapeamento:** mosaico / anamórfico, frontal, multiângulo.
- **Pontos de vista:** frente do DJ, ponto de fechamento, meio da pista, fundo, topo, lateral. A troca mistura uma câmera na outra.
- **Navegação:** órbita, ou voo com mouse + WASD, Q/E e Shift.
- **Estrutura:** layout, tamanho do painel, semente e caos. Largura, raio, arco e folga aparecem só na Curva.

## Créditos

O DJ é o modelo Michelle, personagem Mixamo / Adobe, distribuído nos exemplos do Three.js (`Michelle.glb`, clipe `SambaDance`). Uso conforme os termos Mixamo: projetos pessoais, comerciais e sem fins lucrativos. Three.js é MIT. lil-gui é MIT.

## Backlog

Ainda fora desta versão, de propósito:

- névoa / haze
- iluminação volumétrica
- silhuetas do público
- reflexos de luz no piso
