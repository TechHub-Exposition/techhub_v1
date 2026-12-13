"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { domAnimation, LazyMotion, m, useScroll, useTransform, useMotionValue, useMotionValueEvent, useSpring, useReducedMotion, type MotionValue } from "framer-motion";
import { messages } from "@/lib/messages/en";


const heroCards = [
  { image: "networking", label: messages.home.heroTypes.meetup },
  { image: "workshop", label: messages.home.heroTypes.workshop },
  { image: "collaboration", label: messages.home.heroTypes.hackathon },
  { image: "conference", label: messages.home.heroTypes.conference },
  { image: "networking", label: messages.home.heroTypes.career },
  { image: "conference", label: messages.home.heroTypes.webinar },
  { image: "gala", label: messages.home.heroTypes.networking },
  { image: "community", label: messages.home.heroTypes.exhibition },
];

type Stage = { width: number; height: number; isMobile: boolean };
type Pointer = { x: MotionValue<number>; y: MotionValue<number> };

function TunnelCard({ card, index, progress, pointer, stage }: {
  card: (typeof heroCards)[number]; index: number; progress: MotionValue<number>; pointer: Pointer; stage: Stage;
}) {
  const start = (index / heroCards.length) * 0.45;
  const local = useTransform(progress, [start, start + 0.55], [0, 1]);
  const z = useTransform(local, [0, 1], stage.isMobile ? [-1200, 350] : [-1700, 500]);
  const opacity = useTransform(local, [0, 0.18, 0.82, 0.98], [0, 1, 1, 0]);
  const angle = index * 137.5 * Math.PI / 180;
  const x = Math.cos(angle) * stage.width * (0.28 + (index % 3) * 0.08);
  const y = Math.sin(angle) * stage.height * (0.26 + (index % 2) * 0.09);
  const rotation = (index % 2 === 0 ? 1 : -1) * (3 + (index % 5) * 2);
  const pan = stage.isMobile ? 20 : 45;
  const transform = useTransform([z, pointer.x, pointer.y], ([depth, px, py]: number[]) =>
    `translate3d(calc(-50% + ${x - px * pan}px), calc(-50% + ${y - py * pan}px), ${depth}px) rotateZ(${rotation}deg)`);
  const width = stage.isMobile ? Math.max(130, Math.min(180, stage.width * 0.38)) : Math.max(180, Math.min(270, stage.width * 0.18));
  return (
    <m.div className="tunnel-card" style={{ width, transform, opacity, zIndex: index + 1 }}>
      <Image src={`/images/hero/${card.image}.webp`} alt="" fill sizes="(max-width: 48rem) 38vw, 18vw" />
      <span>{card.label}</span>
    </m.div>
  );
}

export function HomeShowcase({ children }: { children: ReactNode }) {
  const scene = useRef<HTMLElement>(null);
  const [heroVisible, setHeroVisible] = useState(true);
  const [photosComplete, setPhotosComplete] = useState(false);
  const [stage, setStage] = useState<Stage>({ width: 1440, height: 900, isMobile: false });
  const reduce = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 60, damping: 25, mass: 0.5 });
  const y = useSpring(rawY, { stiffness: 60, damping: 25, mass: 0.5 });
  const { scrollYProgress } = useScroll({ target: scene, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 80, damping: 30, restDelta: 0.0001 });
  const still = useMotionValue(0.5);
  const progress = reduce ? still : smooth;
  const photoProgress = useTransform(progress, [0, 0.7], [0, 1]);
  const titleScale = useTransform(progress, [0, 0.5, 1], [0.85, 1, 1]);
  const promptOpacity = useTransform(progress, [0, 0.12], [1, 0]);

  useMotionValueEvent(smooth, "change", (value) => {
    if (!reduce) {
      setHeroVisible(value < 0.94);
      setPhotosComplete(value >= 0.7);
    }
  });

  useEffect(() => {
    if (!reduce) return;
    const element = scene.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [reduce]);

  useEffect(() => {
    const resize = () => setStage({ width: window.innerWidth, height: window.innerHeight, isMobile: window.innerWidth < 768 });
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (reduce) return;
    const move = (event: PointerEvent) => {
      rawX.set((event.clientX / window.innerWidth - 0.5) * 2);
      rawY.set((event.clientY / window.innerHeight - 0.5) * 2);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [reduce, rawX, rawY]);

  return (
    <LazyMotion features={domAnimation}>
      <div className="hero-flow" data-hero-visible={heroVisible} data-photos-complete={photosComplete}>
        <div className="hero-backdrop" aria-hidden="true"><div className="tunnel-rings" /></div>
      <section className="home-stage" ref={scene} aria-labelledby="home-title">
        <div className="showcase-viewport tunnel-viewport" style={{ perspective: stage.isMobile ? "900px" : "1200px" }}>
          <div className="tunnel-cards" aria-hidden="true">
            {heroCards.map((card, index) => <TunnelCard key={card.label} card={card} index={index} progress={photoProgress} pointer={{ x, y }} stage={stage} />)}
          </div>
          <m.div className="showcase-copy tunnel-copy" style={stage.isMobile ? undefined : { scale: titleScale }}>{children}</m.div>
          <m.div className="tunnel-prompt" style={{ opacity: promptOpacity }} aria-hidden="true">{messages.home.heroScroll}<i /></m.div>
        </div>
      </section>
      <AboutTechhub />
      </div>
    </LazyMotion>
  );
}

function RevealWord({ word, index, count, progress }: {
  word: string; index: number; count: number; progress: MotionValue<number>;
}) {
  const opacity = useTransform(progress, [index / count, (index + 1) / count], [0.4, 1]);
  return <m.span style={{ opacity }}>{word}{" "}</m.span>;
}

function AboutTechhub() {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const section = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: paragraph, offset: ["start 0.9", "start 0.55"] });
  const { scrollYProgress: entrance } = useScroll({ target: section, offset: ["start end", "start 0.55"] });
  const entranceY = useTransform(entrance, [0, 1], [48, 0]);
  const entranceOpacity = useTransform(entrance, [0, 1], [0, 1]);
  const words = messages.home.aboutDescription.split(" ");
  return (
    <section id="about" ref={section} className="home-about" aria-labelledby="home-about-title">
      <m.div className="home-about-inner" style={reduce ? undefined : { y: entranceY, opacity: entranceOpacity }}>
        <h2 id="home-about-title">{messages.home.aboutHeading}</h2>
        <p ref={paragraph} className="home-about-text" aria-label={messages.home.aboutDescription}>
          <span aria-hidden="true">{words.map((word, index) => reduce
            ? <span key={index}>{word}{" "}</span>
            : <RevealWord key={index} word={word} index={index} count={words.length} progress={scrollYProgress} />)}</span>
        </p>
      </m.div>
    </section>
  );
}
